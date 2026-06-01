import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide'
});

try {
  const [rows] = await conn.execute(
    `SELECT id, name, category, risk_description FROM process_nodes WHERE is_current=1 ORDER BY category, sort_order`
  );

  const emptyRisks = rows.filter(r => !r.risk_description || r.risk_description.trim() === '');
  console.log(`共 ${rows.length} 个节点，其中 ${emptyRisks.length} 个节点风险提示为空：\n`);
  
  emptyRisks.forEach(r => {
    console.log(`[${r.category}] ${r.name}`);
  });
} finally {
  await conn.end();
}
