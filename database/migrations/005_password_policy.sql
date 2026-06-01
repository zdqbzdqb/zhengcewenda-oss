-- Migration 005: Password Policy Enhancement
-- 添加密码策略相关字段

USE policy_guide;

-- 添加密码策略字段到users表
ALTER TABLE users
  ADD COLUMN password_changed_at TIMESTAMP NULL COMMENT '密码最后修改时间',
  ADD COLUMN force_password_change BOOLEAN DEFAULT FALSE COMMENT '强制修改密码标志';

-- 标记默认admin账户需要修改密码
UPDATE users
SET force_password_change = TRUE
WHERE username = 'admin' AND password_hash = '$2a$10$YourDefaultHashHere';

-- 为现有用户设置初始密码修改时间（使用创建时间）
UPDATE users
SET password_changed_at = created_at
WHERE password_changed_at IS NULL;

-- 添加索引以提升查询性能
CREATE INDEX idx_force_password_change ON users(force_password_change);

-- 验证迁移
SELECT
  COUNT(*) as total_users,
  SUM(CASE WHEN force_password_change = TRUE THEN 1 ELSE 0 END) as users_need_password_change,
  SUM(CASE WHEN password_changed_at IS NOT NULL THEN 1 ELSE 0 END) as users_with_password_date
FROM users;
