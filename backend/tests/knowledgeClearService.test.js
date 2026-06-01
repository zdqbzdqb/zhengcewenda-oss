import {
  buildKnowledgeClearTablePlan,
  clearKnowledgeTables
} from '../src/services/knowledgeClearService.js';

function createMockConn(existingTables) {
  const executed = [];
  return {
    executed,
    async execute(sql, params = []) {
      executed.push({ sql, params });
      if (sql.includes('SELECT DATABASE()')) {
        return [[{ database_name: 'policy_guide system' }]];
      }
      if (sql.includes('information_schema.TABLES')) {
        return [[...existingTables].map((tableName) => ({ table_name: tableName }))];
      }
      if (/DELETE FROM `knowledge_base`/.test(sql) && !existingTables.has('knowledge_base')) {
        throw new Error("Table 'policy_guide.knowledge_base' doesn't exist");
      }
      return [{ affectedRows: 0 }];
    }
  };
}

describe('knowledge clear service', () => {
  test('builds dependency-safe clear order with child tables before regulations', () => {
    const plan = buildKnowledgeClearTablePlan([
      'regulations',
      'regulation_changelog',
      'knowledge_chunks',
      'policy_wiki_pages',
      'policy_wiki_relations',
      'policy_wiki_page_sources',
      'kb_embeddings',
      'kb_entities',
      'kb_relations',
      'kb_chunk_entities',
      'kb_graph_edges',
      'regulation_clause_tags',
      'node_regulation_links'
    ]);

    expect(plan.indexOf('regulation_changelog')).toBeLessThan(plan.indexOf('regulations'));
    expect(plan.indexOf('knowledge_chunks')).toBeLessThan(plan.indexOf('regulations'));
    expect(plan.indexOf('node_regulation_links')).toBeLessThan(plan.indexOf('regulations'));
    expect(plan.indexOf('policy_wiki_relations')).toBeLessThan(plan.indexOf('policy_wiki_pages'));
    expect(plan).not.toContain('knowledge_base');
  });

  test('skips legacy knowledge_base when target database does not have that table', async () => {
    const existingTables = new Set([
      'regulations',
      'regulation_changelog',
      'knowledge_chunks',
      'kb_embeddings'
    ]);
    const conn = createMockConn(existingTables);

    const result = await clearKnowledgeTables(conn);

    expect(result.deletedTables).toEqual([
      'kb_embeddings',
      'knowledge_chunks',
      'regulation_changelog',
      'regulations'
    ]);
    expect(conn.executed.find((entry) => entry.sql.includes('information_schema.TABLES')).params[0]).toBe('policy_guide system');
    expect(conn.executed.some((entry) => /DELETE FROM `knowledge_base`/.test(entry.sql))).toBe(false);
  });
});
