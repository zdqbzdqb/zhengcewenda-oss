/**
 * 检查内部法规
 */
import dotenv from 'dotenv';
dotenv.config();

import { getPool } from '../src/models/mysqlModel.js';

async function main() {
  try {
    const pool = await getPool();
    
    // 查询所有法规
    const [rows] = await pool.execute(`
      SELECT id, title, regulation_type, internal_level, 
             CHAR_LENGTH(content) as content_len,
             SUBSTRING(title, 1, 30) as title_short
      FROM regulations 
      WHERE status = 'active'
      ORDER BY 
        CASE regulation_type 
          WHEN 'internal' THEN 0 
          ELSE 1 
        END,
        internal_level ASC,
        id ASC
    `);
    
    console.log('========================================');
    console.log('   法规列表');
    console.log('========================================\n');
    
    rows.forEach(r => {
      const type = r.regulation_type === 'internal' 
        ? `内部${r.internal_level || '?'}级` 
        : r.regulation_type || '国家';
      console.log(`[${type}] ${r.title_short} (${r.content_len}字)`);
    });
    
    console.log('\n========================================');
    console.log(`总计: ${rows.length} 条`);
    console.log('========================================');
    
  } catch (error) {
    console.error('错误:', error.message);
  } finally {
    process.exit(0);
  }
}

main();
