import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dbConfig = {
  host: 'localhost',
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide',
  charset: 'utf8mb4'
};

async function runMigration() {
  const connection = await mysql.createConnection(dbConfig);
  try {
    // Read SQL file
    const sqlPath = path.join(__dirname, 'add_regulation_levels.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // Split SQL into statements and execute each
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--'));

    console.log(`Found ${statements.length} SQL statements to execute`);

    for (const statement of statements) {
      if (!statement.trim() || statement.trim().startsWith('--')) continue;
      console.log(`Executing: ${statement.substring(0, 60)}...`);
      await connection.execute(statement);
    }

    console.log('Migration completed successfully!');
  } catch (error) {
    if (error.code === 'ER_DUP_FIELDNAME') {
      console.log('Columns already exist, skipping...');
    } else if (error.code === 'ER_TABLE_EXISTS_ERROR') {
      console.log('Table already exists, skipping...');
    } else if (error.code === 'ER_DUP_ENTRY') {
      console.log('Data already inserted, skipping...');
    } else if (error.code === 'ER_DUP_KEYNAME') {
      console.log('Index already exists, skipping...');
    } else {
      console.error('Migration failed:', error.message);
      console.error('SQL State:', error.sqlState);
      console.error('Error Code:', error.code);
    }
  } finally {
    await connection.end();
  }
}

runMigration();
