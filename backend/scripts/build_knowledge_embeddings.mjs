import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getPool } from '../src/models/mysqlModel.js';
import { ensureKnowledgeChunkTables } from '../src/services/knowledgeChunkRepository.js';
import { ensurePolicyWikiTables } from '../src/services/policyWikiRepository.js';
import {
  ensureKnowledgeEmbeddingTables,
  rebuildKnowledgeEmbeddings
} from '../src/services/embeddingRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function parseArgs(argv) {
  const args = {
    force: false,
    limit: 0,
    sourceTypes: null
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--force') {
      args.force = true;
    } else if (arg === '--limit' && argv[i + 1]) {
      args.limit = Number(argv[++i]) || 0;
    } else if (arg === '--source-types' && argv[i + 1]) {
      args.sourceTypes = argv[++i].split(',').map(item => item.trim()).filter(Boolean);
    }
  }

  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const pool = await getPool();

  await ensureKnowledgeChunkTables(pool);
  await ensurePolicyWikiTables(pool);
  await ensureKnowledgeEmbeddingTables(pool);

  console.log('[EmbeddingBuild] start:', JSON.stringify({
    model: process.env.KB_EMBEDDING_PROVIDER === 'hash'
      ? 'hash-cjk-384'
      : process.env.LLM_PROVIDER === 'internal'
      ? (process.env.LLM_INTERNAL_EMBED_MODEL || process.env.LLM_EMBED_MODEL || 'nomic-embed-text')
      : (process.env.LLM_EMBED_MODEL || 'nomic-embed-text'),
    force: args.force,
    limit: args.limit || 'all',
    sourceTypes: args.sourceTypes || ['policy_wiki', 'knowledge_chunk']
  }));

  const result = await rebuildKnowledgeEmbeddings(pool, args);
  console.log('[EmbeddingBuild] done:', JSON.stringify(result));
  await pool.end();
}

if (process.argv[1] && __filename === process.argv[1]) {
  main().catch(error => {
    console.error('[EmbeddingBuild] fatal:', error);
    process.exit(1);
  });
}
