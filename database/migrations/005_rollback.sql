-- Rollback Migration 005: Password Policy Enhancement
-- 回滚密码策略相关字段

USE policy_guide;

-- 删除索引
DROP INDEX IF EXISTS idx_force_password_change ON users;

-- 删除添加的字段
ALTER TABLE users
  DROP COLUMN IF EXISTS password_changed_at,
  DROP COLUMN IF EXISTS force_password_change;

-- 验证回滚
DESCRIBE users;
