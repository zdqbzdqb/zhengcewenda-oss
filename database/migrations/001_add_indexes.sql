-- ============================================
-- 数据库索引优化迁移脚本
-- 任务：Task 1.1 - 数据库索引优化
-- 创建时间：2026-05-07
-- ============================================

USE policy_guide;

-- ============================================
-- 1. regulations 表索引优化
-- ============================================

-- 1.1 复合索引：按法规类型和内部级别查询（高频查询）
-- 用于智能体按优先级检索内部法规（lawQAAgent.js 中的分层检索）
CREATE INDEX idx_regulations_type_level ON regulations(regulation_type, internal_level);

-- 1.2 复合索引：条款标记和父法规ID（条款级检索）
-- 用于 BM25 检索器加载所有条款数据（bm25Retriever.js refreshBM25Index）
CREATE INDEX idx_regulations_clause ON regulations(is_clause, parent_regulation_id);

-- 1.3 单列索引：法规状态（已存在，但确保存在）
-- 用于统计和过滤活跃法规
-- CREATE INDEX idx_regulations_status ON regulations(status);  -- 已在 schema-full.sql 中定义

-- 1.4 全文索引：中文全文检索（使用 ngram 解析器）
-- 用于支持中文分词的全文检索，提升 LIKE 查询性能
-- 注意：MySQL 8.0+ 支持 ngram，token_size=2 表示按 2 个字符切分
ALTER TABLE regulations ADD FULLTEXT INDEX idx_regulations_content_ngram(content) WITH PARSER ngram;

-- ============================================
-- 2. knowledge_base 表索引优化
-- ============================================

-- 2.1 单列索引：父节点ID（树形结构查询）
-- 用于知识库树形结构的父子关系查询（knowledge.js /tree 接口）
CREATE INDEX idx_knowledge_parent ON knowledge_base(parent_id);

-- 2.2 复合索引：导入会话和层级（批量查询优化）
-- 用于按导入批次和层级排序查询
CREATE INDEX idx_knowledge_import_level ON knowledge_base(import_session, level, sort_order);

-- 2.3 单列索引：法规ID关联（关联查询优化）
-- 用于通过 regulation_id 关联查询完整法规原文
CREATE INDEX idx_knowledge_regulation ON knowledge_base(regulation_id);

-- ============================================
-- 3. process_nodes 表索引优化（已有索引，确认）
-- ============================================

-- 已存在的索引（schema-full.sql 中已定义）：
-- INDEX idx_type (type)
-- INDEX idx_owner (owner_dept)

-- 3.1 复合索引：分类和排序（流程图查询优化）
-- 用于按采购方式分类并按顺序排列节点
CREATE INDEX idx_process_category_order ON process_nodes(category, sort_order);

-- ============================================
-- 4. qa_history 表索引优化
-- ============================================

-- 4.1 复合索引：用户和时间（用户历史查询）
-- 用于查询特定用户的问答历史记录
CREATE INDEX idx_qa_user_time ON qa_history(user_id, created_at DESC);

-- ============================================
-- 5. import_tasks 表索引优化
-- ============================================

-- 5.1 复合索引：状态和创建时间（任务列表查询）
-- 用于按状态和时间排序查询导入任务
CREATE INDEX idx_import_status_time ON import_tasks(task_status, created_at DESC);

-- ============================================
-- 索引创建完成提示
-- ============================================

SELECT 'Database indexes created successfully!' AS status;
SELECT
    TABLE_NAME,
    INDEX_NAME,
    INDEX_TYPE,
    GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = 'policy_guide'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
    AND INDEX_NAME NOT IN ('PRIMARY')
GROUP BY TABLE_NAME, INDEX_NAME, INDEX_TYPE
ORDER BY TABLE_NAME, INDEX_NAME;
