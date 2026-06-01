-- 操作审计日志表
-- 用于记录管理员的关键操作，包括登录、法规导入/删除、系统设置修改等

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT PRIMARY KEY AUTO_INCREMENT COMMENT '日志ID',
  user_id INT COMMENT '操作用户ID',
  username VARCHAR(100) COMMENT '用户名',
  action VARCHAR(50) NOT NULL COMMENT '操作类型: login/logout/import/delete/update_settings/refresh_index/create_user/update_user/delete_user',
  target_type VARCHAR(50) COMMENT '目标类型: regulation/llm_config/user等',
  target_id INT COMMENT '目标ID',
  details JSON COMMENT '操作详情（包含method/path/body/query）',
  ip_address VARCHAR(45) COMMENT 'IP地址（支持IPv6）',
  user_agent TEXT COMMENT '用户代理字符串',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  INDEX idx_user (user_id),
  INDEX idx_action (action),
  INDEX idx_created (created_at),
  INDEX idx_target (target_type, target_id),
  INDEX idx_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='操作审计日志';

-- 插入初始化日志
INSERT INTO audit_logs (username, action, details, ip_address)
VALUES ('system', 'init_database', '{"message": "审计日志表初始化"}', '127.0.0.1');
