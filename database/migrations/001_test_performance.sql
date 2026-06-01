-- ============================================
-- 数据库索引性能测试脚本
-- 任务：Task 1.1 - 数据库索引优化
-- 用途：对比添加索引前后的查询性能
-- ============================================

USE policy_guide;

-- ============================================
-- 测试准备：显示当前索引状态
-- ============================================

SELECT '========== 当前索引状态 ==========' AS info;
SELECT
    TABLE_NAME,
    INDEX_NAME,
    INDEX_TYPE,
    NON_UNIQUE,
    GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = 'policy_guide'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
GROUP BY TABLE_NAME, INDEX_NAME, INDEX_TYPE, NON_UNIQUE
ORDER BY TABLE_NAME, INDEX_NAME;

-- ============================================
-- 测试 1: regulations 表 - 按类型和级别查询
-- ============================================

SELECT '========== 测试 1: 按法规类型和级别查询 ==========' AS info;

-- 查询：检索内部法规（按级别优先级）
EXPLAIN ANALYZE
SELECT id, title, content, clause_number, chapter, regulation_type, internal_level
FROM regulations
WHERE regulation_type = 'internal' AND internal_level = 1 AND status = 'active'
ORDER BY internal_level, created_at DESC
LIMIT 10;

-- ============================================
-- 测试 2: regulations 表 - 条款级检索
-- ============================================

SELECT '========== 测试 2: 条款级检索 ==========' AS info;

-- 查询：加载所有条款数据（BM25 索引构建）
EXPLAIN ANALYZE
SELECT r.id, r.title, r.content, r.clause_number, r.chapter, r.parent_regulation_id,
       r.regulation_type, r.internal_level, p.title AS parent_title
FROM regulations r
LEFT JOIN regulations p ON r.parent_regulation_id = p.id
WHERE r.is_clause = TRUE
ORDER BY r.parent_regulation_id, CAST(r.clause_number AS UNSIGNED)
LIMIT 100;

-- ============================================
-- 测试 3: regulations 表 - 全文检索
-- ============================================

SELECT '========== 测试 3: 全文检索（中文） ==========' AS info;

-- 查询：全文检索（使用 ngram）
EXPLAIN ANALYZE
SELECT id, title, SUBSTRING(content, 1, 100) AS content_preview
FROM regulations
WHERE MATCH(content) AGAINST('采购限额标准' IN NATURAL LANGUAGE MODE)
LIMIT 10;

-- ============================================
-- 测试 4: knowledge_base 表 - 树形结构查询
-- ============================================

SELECT '========== 测试 4: 知识库树形结构查询 ==========' AS info;

-- 查询：按父节点ID查询子节点
EXPLAIN ANALYZE
SELECT id, question, category, parent_id, level, sort_order
FROM knowledge_base
WHERE parent_id IS NOT NULL
ORDER BY parent_id, level, sort_order
LIMIT 100;

-- ============================================
-- 测试 5: knowledge_base 表 - 按导入会话查询
-- ============================================

SELECT '========== 测试 5: 按导入会话查询 ==========' AS info;

-- 查询：获取特定导入批次的所有节点
EXPLAIN ANALYZE
SELECT id, question, category, level, sort_order, import_session
FROM knowledge_base
WHERE import_session IS NOT NULL
ORDER BY level, sort_order
LIMIT 100;

-- ============================================
-- 测试 6: process_nodes 表 - 按分类和顺序查询
-- ============================================

SELECT '========== 测试 6: 流程节点按分类查询 ==========' AS info;

-- 查询：获取特定采购方式的流程节点
EXPLAIN ANALYZE
SELECT id, name, type, description, category, sort_order
FROM process_nodes
WHERE category = 'open_tender'
ORDER BY sort_order
LIMIT 50;

-- ============================================
-- 测试 7: qa_history 表 - 用户历史查询
-- ============================================

SELECT '========== 测试 7: 用户问答历史查询 ==========' AS info;

-- 查询：获取特定用户的问答历史
EXPLAIN ANALYZE
SELECT id, question, answer, created_at, response_time_ms
FROM qa_history
WHERE user_id = 'admin-001'
ORDER BY created_at DESC
LIMIT 20;

-- ============================================
-- 测试 8: import_tasks 表 - 按状态查询任务
-- ============================================

SELECT '========== 测试 8: 导入任务状态查询 ==========' AS info;

-- 查询：获取进行中的导入任务
EXPLAIN ANALYZE
SELECT id, file_name, task_status, created_at, updated_at
FROM import_tasks
WHERE task_status IN ('pending', 'processing', 'importing')
ORDER BY created_at DESC
LIMIT 20;

-- ============================================
-- 索引大小统计
-- ============================================

SELECT '========== 索引大小统计 ==========' AS info;

SELECT
    TABLE_NAME,
    INDEX_NAME,
    ROUND(STAT_VALUE * @@innodb_page_size / 1024 / 1024, 2) AS index_size_mb
FROM mysql.innodb_index_stats
WHERE DATABASE_NAME = 'policy_guide'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
    AND STAT_NAME = 'size'
ORDER BY TABLE_NAME, INDEX_NAME;

-- ============================================
-- 表大小统计
-- ============================================

SELECT '========== 表大小统计 ==========' AS info;

SELECT
    TABLE_NAME,
    ROUND(DATA_LENGTH / 1024 / 1024, 2) AS data_size_mb,
    ROUND(INDEX_LENGTH / 1024 / 1024, 2) AS index_size_mb,
    ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024, 2) AS total_size_mb,
    ROUND(INDEX_LENGTH / DATA_LENGTH * 100, 2) AS index_ratio_percent
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = 'policy_guide'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
ORDER BY total_size_mb DESC;

SELECT '========== 性能测试完成 ==========' AS info;
