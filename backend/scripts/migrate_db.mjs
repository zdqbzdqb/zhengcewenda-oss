/**
 * 数据库迁移脚本：
 * 1. 创建 users 表（管理员认证）
 * 2. 为 process_nodes 表扩充详情字段
 */
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const config = {
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide'
};

async function migrate() {
  const conn = await mysql.createConnection(config);

  try {
    console.log('开始数据库迁移...\n');

    // === 1. 创建 users 表 ===
    console.log('1. 创建 users 表...');
    const [userTables] = await conn.execute(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'`,
      [config.database]
    );

    if (userTables.length === 0) {
      await conn.execute(`
        CREATE TABLE users (
          id INT AUTO_INCREMENT PRIMARY KEY,
          username VARCHAR(50) UNIQUE NOT NULL,
          password_hash VARCHAR(255) NOT NULL,
          role ENUM('admin', 'user') DEFAULT 'user',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // 创建默认管理员账号：admin / admin123
      const hash = await bcrypt.hash('admin123', 10);
      await conn.execute(
        'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
        ['admin', hash, 'admin']
      );

      console.log('   ✅ users 表已创建，默认管理员账号: admin / admin123\n');
    } else {
      console.log('   ⏭  users 表已存在，跳过\n');
    }

    // === 2. 扩充 process_nodes 表字段 ===
    console.log('2. 扩充 process_nodes 表详情字段...');

    const fieldsToAdd = [
      { name: 'detailed_description', type: 'TEXT COMMENT "节点详细描述（预设内容）"' },
      { name: 'required_materials', type: 'TEXT COMMENT "所需材料清单（JSON数组，比 required_docs 更详细）"' },
      { name: 'responsible_person', type: 'VARCHAR(100) COMMENT "具体负责人/岗位"' },
      { name: 'output_documents', type: 'TEXT COMMENT "产出文档/成果物（JSON数组）"' },
      { name: 'quality_standards', type: 'TEXT COMMENT "质量标准/验收条件"' },
      { name: 'common_issues', type: 'TEXT COMMENT "常见问题（JSON数组）"' },
      { name: 'tips', type: 'TEXT COMMENT "操作技巧和注意事项"' },
    ];

    for (const field of fieldsToAdd) {
      const [exists] = await conn.execute(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'process_nodes' AND COLUMN_NAME = ?`,
        [config.database, field.name]
      );

      if (exists.length === 0) {
        await conn.execute(`ALTER TABLE process_nodes ADD COLUMN ${field.name} ${field.type}`);
        console.log(`   ✅ 添加字段: ${field.name}`);
      } else {
        console.log(`   ⏭  字段已存在: ${field.name}`);
      }
    }

    console.log('\n数据库迁移完成！');
  } catch (error) {
    console.error('迁移失败:', error.message);
    if (error.sqlMessage) console.error('SQL:', error.sqlMessage);
  } finally {
    await conn.end();
  }
}

migrate();
