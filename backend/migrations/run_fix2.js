import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide',
  waitForConnections: true
});

const amountMaps = {
  open_tender: JSON.stringify({ goods: '≥200万元', service: '≥100万元', engineering: '≥60万元', it: '≥100万元', office: '≥20万元' }),
  invite_tender: JSON.stringify({ goods: '≥200万元', service: '≥100万元', engineering: '≥60万元', it: '≥100万元', office: '≥20万元' }),
  competitive_negotiation: JSON.stringify({ goods: '100-200万元', service: '50-100万元', engineering: '30-60万元', it: '50-100万元', office: '10-20万元' }),
  inquiry: JSON.stringify({ goods: '≤100万元', service: '≤50万元', engineering: '≤30万元', it: '≤50万元', office: '≤10万元' }),
  single_source: JSON.stringify({ goods: '特殊情形', service: '特殊情形', engineering: '特殊情形', it: '特殊情形', office: '特殊情形' }),
};

try {
  await pool.execute('ALTER TABLE procurement_methods ADD COLUMN amount_threshold JSON COMMENT "amount threshold by type" AFTER description');
  console.log('amount_threshold OK');
} catch(e) {
  if (e.message.includes('Duplicate') || e.message.includes('already')) {
    console.log('amount_threshold already exists');
  } else {
    console.error('amount_threshold Error:', e.message);
  }
}

for (const [id, threshold] of Object.entries(amountMaps)) {
  try {
    const [result] = await pool.execute('UPDATE procurement_methods SET amount_threshold = ? WHERE id = ?', [threshold, id]);
    if (result.affectedRows > 0) console.log('Updated', id);
    else console.log('Not found:', id);
  } catch(e) {
    console.error('Update error for', id, e.message);
  }
}

await pool.end();
