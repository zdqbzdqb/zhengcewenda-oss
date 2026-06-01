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
    const sqlPath = path.join(__dirname, '../../database/add_regulation_levels.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // Split SQL into statements and execute each
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--'));

    console.log(`Found ${statements.length} SQL statements to execute`);

    for (const statement of statements) {
      if (!statement.trim() || statement.trim().startsWith('--')) continue;
      console.log(`Executing: ${statement.substring(0, 80)}...`);
      try {
        await connection.execute(statement);
      } catch (e) {
        // Skip common "already exists" errors
        if (['ER_DUP_FIELDNAME', 'ER_TABLE_EXISTS_ERROR', 'ER_DUP_ENTRY', 'ER_DUP_KEYNAME'].includes(e.code)) {
          console.log(`  -> Skipped (already exists)`);
          continue;
        }
        throw e;
      }
    }

    console.log('\n✅ Migration completed successfully!');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    if (error.sqlMessage) {
      console.error('SQL Error:', error.sqlMessage);
    }
  } finally {
    await connection.end();
  }
}

runMigration();
