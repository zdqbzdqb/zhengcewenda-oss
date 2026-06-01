/**
 * 迁移脚本：将现有法规数据按条款拆分
 * 
 * 运行: node backend/scripts/migrate_clauses.js
 */

import 'dotenv/config';
import { getPool } from '../src/models/mysqlModel.js';
import { splitIntoClauses } from '../src/services/clauseSplitter.js';
import { upsertPolicyTaxonomy, tagAndSaveClause } from '../src/services/policyTagRepository.js';
import { v4 as uuidv4 } from 'uuid';

async function ensureColumnsExist(pool) {
  try {
    await pool.execute(`SELECT is_clause FROM regulations LIMIT 1`);
    console.log('数据库字段已存在，跳过');
  } catch {
    console.log('正在添加 is_clause 等字段...');
    const alters = [
      `ALTER TABLE regulations ADD COLUMN is_clause BOOLEAN DEFAULT FALSE`,
      `ALTER TABLE regulations ADD COLUMN clause_number VARCHAR(50) DEFAULT NULL`,
      `ALTER TABLE regulations ADD COLUMN chapter VARCHAR(200) DEFAULT NULL`,
      `ALTER TABLE regulations ADD COLUMN parent_regulation_id VARCHAR(36) DEFAULT NULL`,
      `ALTER TABLE regulations ADD COLUMN regulation_type VARCHAR(50) DEFAULT 'national'`,
      `ALTER TABLE regulations ADD COLUMN internal_level INT DEFAULT NULL`,
      `ALTER TABLE regulations ADD COLUMN hierarchy_rank INT DEFAULT NULL`
    ];
    for (const sql of alters) {
      try { await pool.execute(sql); } catch (e) {
        // 字段可能已存在，忽略错误
      }
    }
    console.log('字段添加完成');
  }
}

async function migrateExistingRegulations() {
  console.log('===== 开始迁移：将现有法规拆分为条款 =====');
  
  const pool = await getPool();
  await upsertPolicyTaxonomy(pool);
  
  // 自动检测并添加所需数据库字段
  await ensureColumnsExist(pool);
  
  // 获取所有已导入的法规（排除已拆分过的条款记录）
  const [regulations] = await pool.execute(
    `SELECT id, title, content FROM regulations WHERE is_clause IS NULL OR is_clause = FALSE`
  );
  
  console.log(`找到 ${regulations.length} 篇待拆分法规`);
  
  let totalClauses = 0;
  
  for (const reg of regulations) {
    console.log(`\n正在拆分: ${reg.title} (${reg.id})`);
    
    const clauses = splitIntoClauses(reg.content, reg.title, reg.id);
    
    if (clauses.length === 0) {
      console.log(`  ⚠ 未找到条款格式，跳过`);
      continue;
    }
    
    // 逐条存入数据库
    for (const clause of clauses) {
      const clauseId = uuidv4();
      
      // 存入 regulations 表（作为独立条目）
      await pool.execute(
        `INSERT INTO regulations (id, title, content, category, status, regulation_type, hierarchy_rank, is_clause, clause_number, chapter, parent_regulation_id)
         VALUES (?, ?, ?, '国家法规', 'active', 'national', 5, TRUE, ?, ?, ?)`,
        [
          clauseId,
          `${reg.title} 第${clause.clauseNumber}条`,
          clause.fullText,
          clause.clauseNumber,
          clause.chapter || '',
          reg.id
        ]
      );
      
      // 同步更新 knowledge_base（用于前端检索）
      await pool.execute(
        `INSERT INTO knowledge_base (id, question, answer, category, priority_level, regulation_id, created_at)
         VALUES (?, ?, ?, '国家法规', 5, ?, NOW())`,
        [
          clauseId,
          `${reg.title} 第${clause.clauseNumber}条`,
          clause.fullText,
          clause.regulationId || reg.id
        ]
      );

      try {
        await tagAndSaveClause(pool, {
          id: clauseId,
          title: `${reg.title} 第${clause.clauseNumber}条`,
          content: clause.fullText,
          category: '国家法规',
          chapter: clause.chapter || '',
          parent_regulation_id: reg.id,
          regulation_type: 'national',
          internal_level: null
        });
      } catch (tagError) {
        console.warn('  标签保存失败:', tagError.message);
      }
      
      totalClauses++;
    }
    
    // 标记原法规为已拆分
    await pool.execute(
      `UPDATE regulations SET is_clause = TRUE WHERE id = ?`,
      [reg.id]
    );
    
    console.log(`  ✅ 拆分为 ${clauses.length} 条`);
  }

  console.log(`\n===== 迁移完成: 共拆分 ${totalClauses} 条条款 =====`);

  // 触发BM25索引刷新
  try {
    console.log('\n正在刷新BM25索引...');
    const { refreshBM25Index } = await import('../src/services/lawQAAgent.js');
    await refreshBM25Index();
    console.log('✅ BM25索引刷新成功');
  } catch (error) {
    console.error('⚠ BM25索引刷新失败:', error.message);
    console.log('提示: 可在管理界面手动刷新索引');
  }

  process.exit(0);
}

migrateExistingRegulations().catch(err => {
  console.error('迁移失败:', err);
  process.exit(1);
});
