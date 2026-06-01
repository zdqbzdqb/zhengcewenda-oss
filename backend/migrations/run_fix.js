import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide',
  waitForConnections: true
});

try {
  await pool.execute('ALTER TABLE process_nodes ADD COLUMN is_current TINYINT DEFAULT 1 AFTER applicable_types');
  console.log('is_current OK');
} catch(e) {
  if (e.message.includes('Duplicate') || e.message.includes('already')) {
    console.log('is_current already exists');
  } else {
    console.error('is_current Error:', e.message);
  }
}

try {
  await pool.execute('ALTER TABLE process_nodes ADD COLUMN version INT DEFAULT 1 AFTER is_current');
  console.log('version OK');
} catch(e) {
  if (e.message.includes('Duplicate') || e.message.includes('already')) {
    console.log('version already exists');
  } else {
    console.error('version Error:', e.message);
  }
}

try {
  await pool.execute('UPDATE process_nodes SET is_current = 1, version = 1 WHERE is_current IS NULL');
  console.log('rows updated OK');
} catch(e) {
  console.error('update Error:', e.message);
}

await pool.end();
