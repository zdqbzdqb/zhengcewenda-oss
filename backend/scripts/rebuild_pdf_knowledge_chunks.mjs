import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pdfParse from 'pdf-parse';
import { getPool } from '../src/models/mysqlModel.js';
import { ensureKnowledgeChunkTables, replaceRegulationChunks } from '../src/services/knowledgeChunkRepository.js';
import { ensurePolicyWikiTables, rebuildPolicyWikiForRegulation } from '../src/services/policyWikiRepository.js';
import { ensureKnowledgeEmbeddingTables, rebuildKnowledgeEmbeddings } from '../src/services/embeddingRepository.js';
import { ensurePolicyGraphTables, rebuildPolicyGraph } from '../src/services/policyGraphRepository.js';
import { splitIntoClauses } from '../src/services/clauseSplitter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function parseArgs(argv) {
  const args = {
    sourceDir: path.resolve(__dirname, '../../guojiafagui'),
    clearAllChunks: false,
    buildEmbeddings: false,
    buildGraph: false,
    dryRun: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--source' && argv[i + 1]) {
      args.sourceDir = path.resolve(argv[++i]);
    } else if (arg === '--clear-all-chunks') {
      args.clearAllChunks = true;
    } else if (arg === '--build-embeddings') {
      args.buildEmbeddings = true;
    } else if (arg === '--build-graph') {
      args.buildGraph = true;
    } else if (arg === '--dry-run') {
      args.dryRun = true;
    }
  }

  return args;
}

function titleFromFile(filePath) {
  return path.basename(filePath, path.extname(filePath))
    .replace(/_+/g, '_')
    .trim();
}

function deterministicPdfId(filePath) {
  const base = path.basename(filePath).toLowerCase();
  const hash = crypto.createHash('sha1').update(`guojiafagui:${base}`).digest('hex').slice(0, 32);
  return `pdf-${hash}`;
}

function normalizePdfText(text = '') {
  const rawLines = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];
    if (/^\d+$/.test(line)) continue;
    if (/^[·\-—_]{2,}$/.test(line)) continue;
    if (/^目录$/.test(line)) continue;
    if (/^第[一二三四五六七八九十百千万零〇两0-9]+[章节编]\s*\S*$/.test(line) && rawLines[i + 1] && rawLines[i + 1].length <= 6 && !/^第[一二三四五六七八九十百千万零〇两0-9]+[章节条]/.test(rawLines[i + 1])) {
      line = `${line}${rawLines[++i]}`;
    }
    lines.push(line);
  }

  return lines.join('\n').trim();
}

async function extractPdfText(filePath) {
  const data = await pdfParse(fs.readFileSync(filePath));
  const text = normalizePdfText(data.text);
  return {
    text,
    pages: data.numpages || 0,
    rawChars: data.text?.length || 0
  };
}

async function upsertPdfRegulation(conn, { id, title, content, sourceFile }) {
  await conn.execute(
    `INSERT INTO regulations
       (id, title, content, category, status, source_file, effective_date, regulation_type, internal_level, is_clause)
     VALUES (?, ?, ?, ?, 'active', ?, CURDATE(), 'national', NULL, FALSE)
     ON DUPLICATE KEY UPDATE
       title = VALUES(title),
       content = VALUES(content),
       category = VALUES(category),
       status = 'active',
       source_file = VALUES(source_file),
       regulation_type = 'national',
       internal_level = NULL,
       is_clause = FALSE,
       updated_at = CURRENT_TIMESTAMP`,
    [id, title, content, 'government_procurement', sourceFile]
  );
}

function deterministicClauseId(regulationId, clauseNumber, text) {
  const hash = crypto.createHash('sha1').update(`${regulationId}:${clauseNumber}:${text.slice(0, 80)}`).digest('hex').slice(0, 29);
  return `clause-${hash}`;
}

async function replacePdfClauses(conn, { regulationId, title, content }) {
  const clauses = splitIntoClauses(content, title, regulationId);
  await conn.execute('DELETE FROM regulations WHERE parent_regulation_id = ? AND is_clause = TRUE', [regulationId]);

  const records = [];
  for (const clause of clauses) {
    const clauseId = deterministicClauseId(regulationId, clause.clauseNumber, clause.fullText);
    const clauseTitle = `${title} 第${clause.clauseNumber}条`;
    await conn.execute(
      `INSERT INTO regulations
         (id, title, content, category, status, source_file, effective_date,
          regulation_type, internal_level, is_clause, clause_number, chapter, parent_regulation_id)
       VALUES (?, ?, ?, 'government_procurement', 'active', NULL, CURDATE(),
          'national', NULL, TRUE, ?, ?, ?)`,
      [clauseId, clauseTitle, clause.fullText, clause.clauseNumber, clause.chapter || '', regulationId]
    );
    records.push({
      id: clauseId,
      title: clauseTitle,
      content: clause.fullText,
      fullText: clause.fullText,
      clauseNumber: clause.clauseNumber,
      chapter: clause.chapter || ''
    });
  }
  return records;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.sourceDir)) {
    throw new Error(`PDF source directory not found: ${args.sourceDir}`);
  }

  const pdfFiles = fs.readdirSync(args.sourceDir)
    .filter(file => file.toLowerCase().endsWith('.pdf'))
    .map(file => path.join(args.sourceDir, file))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b), 'zh-CN'));

  console.log(`[PdfChunkRebuild] source=${args.sourceDir}`);
  console.log(`[PdfChunkRebuild] pdfFiles=${pdfFiles.length}, clearAllChunks=${args.clearAllChunks}, dryRun=${args.dryRun}`);
  if (pdfFiles.length === 0) return;

  const pool = await getPool();
  await ensureKnowledgeChunkTables(pool);
  await ensurePolicyWikiTables(pool);
  await ensureKnowledgeEmbeddingTables(pool);
  await ensurePolicyGraphTables(pool);

  if (args.clearAllChunks && !args.dryRun) {
    await pool.execute('DELETE FROM knowledge_chunks');
    await pool.execute('DELETE FROM policy_wiki_page_sources');
    await pool.execute('DELETE FROM policy_wiki_relations');
    await pool.execute('DELETE FROM policy_wiki_pages');
    await pool.execute('DELETE FROM kb_embeddings');
    await pool.execute('DELETE FROM kb_relations');
    await pool.execute('DELETE FROM kb_chunk_entities');
    await pool.execute('DELETE FROM kb_graph_edges');
    console.log('[PdfChunkRebuild] cleared all existing knowledge_chunks');
  }

  let success = 0;
  let failed = 0;

  for (const filePath of pdfFiles) {
    const title = titleFromFile(filePath);
    const id = deterministicPdfId(filePath);
    try {
      const extracted = await extractPdfText(filePath);
      if (extracted.text.length < 200) {
        throw new Error(`extracted text too short: ${extracted.text.length} chars`);
      }

      if (args.dryRun) {
        console.log(`[PdfChunkRebuild] DRY ${title}: pages=${extracted.pages}, chars=${extracted.text.length}`);
        success += 1;
        continue;
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await upsertPdfRegulation(conn, {
          id,
          title,
          content: extracted.text,
          sourceFile: path.basename(filePath)
        });
        const clauseRecords = await replacePdfClauses(conn, {
          regulationId: id,
          title,
          content: extracted.text
        });
        const result = await replaceRegulationChunks(conn, {
          regulationId: id,
          title,
          content: extracted.text,
          category: 'government_procurement',
          regulationType: 'national',
          parentRegulationId: null
        }, {
          strategy: process.env.KB_CHUNK_STRATEGY || 'auto',
          enableParentChild: process.env.KB_ENABLE_PARENT_CHILD !== 'false',
          parentChunkSize: process.env.KB_PARENT_CHUNK_SIZE || 4096,
          childChunkSize: process.env.KB_CHILD_CHUNK_SIZE || 512,
          childChunkOverlap: process.env.KB_CHILD_CHUNK_OVERLAP || 80,
          chunkOverlap: process.env.KB_CHUNK_OVERLAP || 100
        });
        const wiki = await rebuildPolicyWikiForRegulation(conn, {
          id,
          title,
          content: extracted.text,
          category: 'government_procurement',
          regulationType: 'national',
          internalLevel: null
        }, clauseRecords);
        await conn.commit();
        success += 1;
        console.log(`[PdfChunkRebuild] ${title}: pages=${extracted.pages}, chars=${extracted.text.length}, clauses=${clauseRecords.length}, parents=${result.parentChunks}, children=${result.childChunks}, skipped=${result.skippedChunks}, wiki=${wiki.pages}, strategy=${result.selectedStrategy}`);
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    } catch (error) {
      failed += 1;
      console.error(`[PdfChunkRebuild] failed ${title}:`, error.message);
    }
  }

  const [counts] = await pool.execute(`
    SELECT chunk_type, COUNT(*) AS count
    FROM knowledge_chunks
    GROUP BY chunk_type
    ORDER BY chunk_type
  `);
  console.log('[PdfChunkRebuild] chunk counts:', JSON.stringify(counts));
  if (args.buildEmbeddings && !args.dryRun) {
    const embeddingResult = await rebuildKnowledgeEmbeddings(pool, { force: true });
    console.log('[PdfChunkRebuild] embedding build:', JSON.stringify(embeddingResult));
  }
  if (args.buildGraph && !args.dryRun) {
    const graphResult = await rebuildPolicyGraph(pool);
    console.log('[PdfChunkRebuild] graph build:', JSON.stringify(graphResult));
  }
  console.log(`[PdfChunkRebuild] done: success=${success}, failed=${failed}`);
  await pool.end();
}

if (process.argv[1] && __filename === process.argv[1]) {
  main().catch(error => {
    console.error('[PdfChunkRebuild] fatal:', error);
    process.exit(1);
  });
}
