/**
 * 数据库迁移脚本：为 process_nodes 表添加 risk_description 字段
 * 用法: node add_risk_column.mjs
 */
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

async function migrate() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'policy_guide system'
  });

  try {
    console.log('开始迁移：为 process_nodes 表添加 risk_description 字段...');

    // 检查字段是否已存在
    const [columns] = await connection.execute(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'process_nodes' AND COLUMN_NAME = 'risk_description'`,
      [process.env.DB_NAME || 'policy_guide system']
    );

    if (columns.length > 0) {
      console.log('✅ risk_description 字段已存在，无需迁移');
      return;
    }

    // 添加字段
    await connection.execute(
      `ALTER TABLE process_nodes 
       ADD COLUMN risk_description TEXT COMMENT '风险提示（JSON数组或文本），每个节点专属的风险说明'`
    );

    console.log('✅ 成功添加 risk_description 字段');

    // 验证
    const [verify] = await connection.execute(
      `SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_COMMENT 
       FROM INFORMATION_SCHEMA.COLUMNS 
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'process_nodes' AND COLUMN_NAME = 'risk_description'`,
      [process.env.DB_NAME || 'policy_guide system']
    );

    console.log('字段信息:', JSON.stringify(verify[0], null, 2));
  } catch (error) {
    console.error('迁移失败:', error.message);
  } finally {
    await connection.end();
  }
}

migrate();
