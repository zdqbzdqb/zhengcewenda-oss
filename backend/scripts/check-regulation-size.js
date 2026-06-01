/**
 * 检查数据库中法规内容总量
 */

import dotenv from 'dotenv';
dotenv.config();

import { getPool } from '../src/models/mysqlModel.js';

async function main() {
  try {
    const pool = await getPool();
    
    // 查询法规数量和总大小
    const [stats] = await pool.execute(`
      SELECT 
        COUNT(*) as total_count,
        SUM(LENGTH(content)) as total_bytes,
        SUM(CHAR_LENGTH(content)) as total_chars,
        SUM(CHAR_LENGTH(content) / 10000) as total_wan_chars,
        GROUP_CONCAT(
          CONCAT(id, ': ', title, ' (', CHAR_LENGTH(content), '字)')
          SEPARATOR '\n'
        ) as details
      FROM regulations 
      WHERE status = 'active'
    `);
    
    const stat = stats[0];
    
    console.log('========================================');
    console.log('   法规知识库统计');
    console.log('========================================');
    console.log(`\n📊 法规总数: ${stat.total_count} 条`);
    console.log(`📏 总字符数: ${stat.total_chars.toLocaleString()} 字`);
    console.log(`📏 约 ${stat.total_wan_chars.toFixed(2)} 万字`);
    console.log(`💾 总大小: ${(stat.total_bytes / 1024).toFixed(2)} KB`);
    
    console.log('\n📋 各法规详情:');
    console.log('----------------------------------------');
    console.log(stat.details);
    console.log('----------------------------------------');
    
    // 检查是否适合 qwen3.5:9B 上下文
    const contextTokens = stat.total_chars;
    console.log('\n🔍 模型适配分析:');
    
    if (contextTokens <= 32768) {
      console.log('   ✅ 可以直接放入 qwen3.5 默认上下文 (32768 tokens)');
    } else if (contextTokens <= 131072) {
      console.log('   ⚠️ 超出默认上下文，但可以设置 num_ctx=131072');
    } else {
      console.log(`   ❌ 超出最大上下文窗口 (约13万字)`);
      console.log(`   💡 建议：检索相关法规后，只发送最相关的 3-5 条`);
    }
    
    console.log('\n========================================');
    
  } catch (error) {
    console.error('错误:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

main();
