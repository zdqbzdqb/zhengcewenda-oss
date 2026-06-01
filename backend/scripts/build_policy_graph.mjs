import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getPool } from '../src/models/mysqlModel.js';
import { ensureKnowledgeChunkTables } from '../src/services/knowledgeChunkRepository.js';
import { ensurePolicyWikiTables } from '../src/services/policyWikiRepository.js';
import {
  ensurePolicyGraphTables,
  rebuildPolicyGraph
} from '../src/services/policyGraphRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const pool = await getPool();
  await ensureKnowledgeChunkTables(pool);
  await ensurePolicyWikiTables(pool);
  await ensurePolicyGraphTables(pool);

  const result = await rebuildPolicyGraph(pool);
  console.log('[PolicyGraphBuild] done:', JSON.stringify(result));
  await pool.end();
}

if (process.argv[1] && __filename === process.argv[1]) {
  main().catch(error => {
    console.error('[PolicyGraphBuild] fatal:', error);
    process.exit(1);
  });
}
