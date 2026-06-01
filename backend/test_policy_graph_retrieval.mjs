import dotenv from 'dotenv';
import { getPool } from './src/models/mysqlModel.js';
import {
  ensurePolicyGraphTables,
  rebuildPolicyGraph,
  searchPolicyGraph
} from './src/services/policyGraphRepository.js';

dotenv.config({ path: './backend/.env' });

const pool = await getPool();
await ensurePolicyGraphTables(pool);

const [[countsBefore]] = await pool.execute(`
  SELECT
    (SELECT COUNT(*) FROM kb_entities WHERE status = 'active') AS entities,
    (SELECT COUNT(*) FROM kb_chunk_entities) AS links
`);

if (!Number(countsBefore?.entities || 0) || !Number(countsBefore?.links || 0)) {
  await rebuildPolicyGraph(pool);
}

const cases = [
  {
    question: '评标专家身体不适无法继续评审怎么办',
    expected: [/专家|评审|评标|身体不适|重新组建|补足|开标/]
  },
  {
    question: '中标公示期有人举报反馈问题怎么处理',
    expected: [/中标|成交|质疑|投诉|举报|异议/]
  }
];

for (const item of cases) {
  const rows = await searchPolicyGraph(pool, item.question, { limit: 8 });
  if (!rows.length) {
    throw new Error(`graph retrieval returned no rows for: ${item.question}`);
  }
  const titles = rows.map(row => row.title || '').join('\n');
  if (!item.expected.some(pattern => pattern.test(titles))) {
    throw new Error(`graph retrieval did not hit expected topic for: ${item.question}\n${titles}`);
  }
}

console.log(`[PolicyGraphRetrieval] ok: ${cases.length} cases`);
await pool.end();
