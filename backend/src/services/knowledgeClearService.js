const KNOWLEDGE_CLEAR_ORDER = Object.freeze([
  'policy_wiki_relations',
  'policy_wiki_page_sources',
  'kb_relations',
  'kb_chunk_entities',
  'kb_graph_edges',
  'kb_embeddings',
  'regulation_clause_tags',
  'node_regulation_links',
  'knowledge_chunks',
  'knowledge_base',
  'regulation_changelog',
  'policy_wiki_pages',
  'kb_entities',
  'regulations'
]);

function quoteIdentifier(identifier) {
  if (!/^[A-Za-z0-9_]+$/.test(identifier)) {
    throw new Error(`Unsafe table name: ${identifier}`);
  }
  return `\`${identifier}\``;
}

export function buildKnowledgeClearTablePlan(existingTables = []) {
  const existing = new Set([...existingTables].map((table) => String(table)));
  return KNOWLEDGE_CLEAR_ORDER.filter((table) => existing.has(table));
}

export async function listExistingKnowledgeTables(conn, databaseName) {
  const schemaName = databaseName || await getCurrentDatabaseName(conn);
  if (!schemaName) {
    throw new Error('无法确认当前数据库，请检查 DB_NAME 或 MySQL 连接配置');
  }

  const [rows] = await conn.execute(
    `SELECT TABLE_NAME AS table_name
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ?
       AND TABLE_NAME IN (${KNOWLEDGE_CLEAR_ORDER.map(() => '?').join(',')})`,
    [schemaName, ...KNOWLEDGE_CLEAR_ORDER]
  );
  return rows.map((row) => row.table_name || row.TABLE_NAME).filter(Boolean);
}

export async function getCurrentDatabaseName(conn) {
  const [rows] = await conn.execute('SELECT DATABASE() AS database_name');
  return rows?.[0]?.database_name || rows?.[0]?.['DATABASE()'] || null;
}

export async function clearKnowledgeTables(conn, databaseName) {
  const existingTables = await listExistingKnowledgeTables(conn, databaseName);
  const tablePlan = buildKnowledgeClearTablePlan(existingTables);
  const deletedTables = [];

  for (const table of tablePlan) {
    await conn.execute(`DELETE FROM ${quoteIdentifier(table)}`);
    deletedTables.push(table);
  }

  return {
    deletedTables,
    skippedTables: KNOWLEDGE_CLEAR_ORDER.filter((table) => !tablePlan.includes(table))
  };
}

export default {
  buildKnowledgeClearTablePlan,
  clearKnowledgeTables,
  listExistingKnowledgeTables
};
