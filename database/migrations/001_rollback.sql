-- ============================================
-- 数据库索引回滚脚本
-- 任务：Task 1.1 - 数据库索引优化（回滚）
-- 创建时间：2026-05-07
-- ============================================

USE policy_guide;

-- ============================================
-- 删除 regulations 表索引
-- ============================================

DROP INDEX idx_regulations_type_level ON regulations;
DROP INDEX idx_regulations_clause ON regulations;
DROP INDEX idx_regulations_content_ngram ON regulations;

-- ============================================
-- 删除 knowledge_base 表索引
-- ============================================

DROP INDEX idx_knowledge_parent ON knowledge_base;
DROP INDEX idx_knowledge_import_level ON knowledge_base;
DROP INDEX idx_knowledge_regulation ON knowledge_base;

-- ============================================
-- 删除 process_nodes 表索引
-- ============================================

DROP INDEX idx_process_category_order ON process_nodes;

-- ============================================
-- 删除 qa_history 表索引
-- ============================================

DROP INDEX idx_qa_user_time ON qa_history;

-- ============================================
-- 删除 import_tasks 表索引
-- ============================================

DROP INDEX idx_import_status_time ON import_tasks;

-- ============================================
-- 回滚完成提示
-- ============================================

SELECT 'Database indexes rolled back successfully!' AS status;
