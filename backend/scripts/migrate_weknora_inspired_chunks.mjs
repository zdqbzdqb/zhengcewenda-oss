import { getPool } from '../src/models/mysqlModel.js';
import { ensureKnowledgeChunkTables, replaceRegulationChunks } from '../src/services/knowledgeChunkRepository.js';
import { ensurePolicyWikiTables, rebuildPolicyWikiForRegulation } from '../src/services/policyWikiRepository.js';
import { ensureKnowledgeEmbeddingTables, rebuildKnowledgeEmbeddings } from '../src/services/embeddingRepository.js';
import { ensurePolicyGraphTables, rebuildPolicyGraph } from '../src/services/policyGraphRepository.js';
import { fileURLToPath } from 'url';
import path from 'path';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const buildEmbeddings = process.argv.includes('--build-embeddings');
  const buildGraph = process.argv.includes('--build-graph');
  const pool = await getPool();
  await ensureKnowledgeChunkTables(pool);
  await ensurePolicyWikiTables(pool);
  await ensureKnowledgeEmbeddingTables(pool);
  await ensurePolicyGraphTables(pool);

  let [rows] = await pool.execute(`
    SELECT id, title, content, category, regulation_type, internal_level
    FROM regulations
    WHERE (is_clause IS NULL OR is_clause = FALSE)
      AND status = 'active'
      AND content IS NOT NULL
      AND LENGTH(content) > 0
    ORDER BY created_at ASC
  `);
  if (rows.length === 0) {
    console.warn('[ChunkMigration] no parent regulations found; falling back to active clause records');
    [rows] = await pool.execute(`
      SELECT id, title, content, category, regulation_type, internal_level, parent_regulation_id
      FROM regulations
      WHERE is_clause = TRUE
        AND status = 'active'
        AND content IS NOT NULL
        AND LENGTH(content) > 0
      ORDER BY created_at ASC
    `);
  }

  console.log(`[ChunkMigration] found ${rows.length} source records`);
  let success = 0;
  let failed = 0;

  for (const row of rows) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await replaceRegulationChunks(conn, {
        regulationId: row.id,
        title: row.title,
        content: row.content,
        category: row.category,
        regulationType: row.regulation_type || 'national',
        internalLevel: row.internal_level || null,
        parentRegulationId: row.parent_regulation_id || null
      }, {
        strategy: process.env.KB_CHUNK_STRATEGY || 'auto',
        enableParentChild: process.env.KB_ENABLE_PARENT_CHILD !== 'false',
        parentChunkSize: process.env.KB_PARENT_CHUNK_SIZE || 3600,
        childChunkSize: process.env.KB_CHILD_CHUNK_SIZE || 520,
        childChunkOverlap: process.env.KB_CHILD_CHUNK_OVERLAP || 80
      });
      const wiki = await rebuildPolicyWikiForRegulation(conn, {
        id: row.id,
        title: row.title,
        content: row.content,
        category: row.category,
        regulationType: row.regulation_type || 'national',
        internalLevel: row.internal_level || null
      });
      await conn.commit();
      success += 1;
      console.log(`[ChunkMigration] ${row.title}: ${result.parentChunks} parents, ${result.childChunks} children, skipped=${result.skippedChunks}, wiki=${wiki.pages}, strategy=${result.selectedStrategy}`);
    } catch (error) {
      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error(`[ChunkMigration] rollback failed: ${row.title} (${row.id})`, rollbackError.message);
      }
      failed += 1;
      console.error(`[ChunkMigration] failed: ${row.title} (${row.id})`, error.message);
    } finally {
      conn.release();
    }
  }

  console.log(`[ChunkMigration] done: success=${success}, failed=${failed}`);
  if (buildEmbeddings) {
    const embeddingResult = await rebuildKnowledgeEmbeddings(pool, { force: true });
    console.log('[ChunkMigration] embedding build:', JSON.stringify(embeddingResult));
  }
  if (buildGraph) {
    const graphResult = await rebuildPolicyGraph(pool);
    console.log('[ChunkMigration] graph build:', JSON.stringify(graphResult));
  }
  await pool.end();
}

if (process.argv[1] && __filename === process.argv[1]) {
  main().catch(error => {
    console.error('[ChunkMigration] fatal:', error);
    process.exit(1);
  });
}
