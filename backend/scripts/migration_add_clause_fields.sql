-- ============================================
-- 数据库迁移：为 regulations 表添加条款拆分相关字段
-- 运行方式：在 MySQL 客户端或 backend 启动时自动执行
-- ============================================

-- 1. 添加 is_clause 标记字段
ALTER TABLE regulations
  ADD COLUMN is_clause BOOLEAN DEFAULT FALSE COMMENT '是否为拆分后的独立条款',
  ADD COLUMN clause_number VARCHAR(50) DEFAULT NULL COMMENT '条号（如 1, 2, 3）',
  ADD COLUMN chapter VARCHAR(200) DEFAULT NULL COMMENT '所属章节名称',
  ADD COLUMN parent_regulation_id VARCHAR(36) DEFAULT NULL COMMENT '引用的原始法规 ID',
  ADD INDEX idx_is_clause (is_clause),
  ADD INDEX idx_parent_regulation (parent_regulation_id),
  ADD INDEX idx_clause_number (clause_number);

-- 2. 添加 regulation_type 和 internal_level 字段（如果不存在）
-- 部分已导入数据可能没有这些字段
ALTER TABLE regulations
  ADD COLUMN regulation_type VARCHAR(50) DEFAULT 'national' COMMENT 'national=国家法规, internal=内部规章',
  ADD COLUMN internal_level INT DEFAULT NULL COMMENT '内部规章级别';
