import dotenv from 'dotenv';
import { getPool } from './src/models/mysqlModel.js';
import { searchKnowledgeChunks } from './src/services/knowledgeChunkRepository.js';
import { ensurePolicyWikiTables, searchPolicyWikiPages } from './src/services/policyWikiRepository.js';

dotenv.config({ path: './backend/.env' });

const queries = [
  '采购电脑 150万 公开招标 数额标准',
  '评标 专家 身体不适 离场',
  '应急采购 紧急采购 规定',
  '营区绿化 15万 服务 工程 采购方式'
];

const pool = await getPool();
await ensurePolicyWikiTables(pool);

const [counts] = await pool.execute(`
  SELECT chunk_type, COUNT(*) c, ROUND(AVG(char_count)) avg_chars, MAX(char_count) max_chars
  FROM knowledge_chunks
  GROUP BY chunk_type
  ORDER BY chunk_type
`);
console.log('[Audit] chunk counts:', JSON.stringify(counts));

const [wikiCounts] = await pool.execute(`
  SELECT page_type, COUNT(*) c, ROUND(AVG(char_count)) avg_chars
  FROM policy_wiki_pages
  GROUP BY page_type
  ORDER BY page_type
`);
console.log('[Audit] wiki counts:', JSON.stringify(wikiCounts));

const [pdfRegs] = await pool.execute(`
  SELECT title, LENGTH(content) len, source_file
  FROM regulations
  WHERE id LIKE 'pdf-%'
  ORDER BY title
`);
console.log('[Audit] pdf regulations:', JSON.stringify(pdfRegs.map(row => ({
  title: row.title,
  len: row.len,
  source: row.source_file
}))));

for (const query of queries) {
  const rows = await searchKnowledgeChunks(pool, query, { limit: 5 });
  console.log(`\n[Audit] query=${query}`);
  const wikiRows = await searchPolicyWikiPages(pool, query, { limit: 3 });
  for (const row of wikiRows) {
    console.log(JSON.stringify({
      source: 'policy_wiki',
      title: row.title,
      type: row.pageType,
      keywordScore: row.keywordScore,
      score: row.score
    }));
  }
  for (const row of rows) {
    console.log(JSON.stringify({
      source: 'knowledge_chunks',
      title: row.title,
      header: row.contextHeader,
      keywordScore: row.keywordScore,
      score: row.score
    }));
  }
}

await pool.end();
