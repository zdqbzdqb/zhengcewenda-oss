import mysql from 'mysql2/promise';

async function fixLevelNames() {
  const conn = await mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '1qaz2wsx',
    database: 'policy_guide',
    charset: 'utf8mb4'
  });

  try {
    await conn.execute("UPDATE internal_regulation_levels SET level_name = '一级', description = '最高级别内部法规' WHERE level_number = 1");
    await conn.execute("UPDATE internal_regulation_levels SET level_name = '二级', description = '第二级别内部法规' WHERE level_number = 2");
    await conn.execute("UPDATE internal_regulation_levels SET level_name = '三级', description = '第三级别内部法规' WHERE level_number = 3");
    await conn.execute("UPDATE internal_regulation_levels SET level_name = '四级', description = '第四级别内部法规' WHERE level_number = 4");
    console.log('✅ Level names updated successfully');
  } finally {
    await conn.end();
  }
}

fixLevelNames();
