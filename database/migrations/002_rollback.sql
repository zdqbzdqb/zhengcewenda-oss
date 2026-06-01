-- 法规版本管理回滚脚本
-- 撤销版本控制功能的所有数据库变更

USE policy_guide;

-- 删除新增的表
DROP TABLE IF EXISTS regulation_changelog;
DROP TABLE IF EXISTS regulation_versions;

-- 删除索引
DROP INDEX IF EXISTS idx_regulations_status ON regulations;
DROP INDEX IF EXISTS idx_regulations_version ON regulations;
DROP INDEX IF EXISTS idx_regulations_superseded_by ON regulations;

-- 删除新增的字段
ALTER TABLE regulations
  DROP COLUMN IF EXISTS version,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS effective_date_v2,
  DROP COLUMN IF EXISTS superseded_by,
  DROP COLUMN IF EXISTS revision_notes;
