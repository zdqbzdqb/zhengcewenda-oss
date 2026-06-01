-- 问答历史记录表
-- 用于记录用户问答历史，分析高频问题，优化检索效果

CREATE TABLE IF NOT EXISTS qa_history (
  id INT PRIMARY KEY AUTO_INCREMENT,
  question TEXT NOT NULL COMMENT '用户问题',
  answer TEXT COMMENT 'AI回答',
  sources JSON COMMENT '引用的法规来源',
  agent_type VARCHAR(50) DEFAULT 'lawQAAgent' COMMENT '使用的智能体类型',
  user_id INT COMMENT '用户ID（可选）',
  session_id VARCHAR(100) COMMENT '会话ID',
  response_time INT COMMENT '响应时间(ms)',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '提问时间',
  INDEX idx_created (created_at),
  INDEX idx_user (user_id),
  INDEX idx_session (session_id),
  INDEX idx_agent (agent_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='问答历史记录';

-- 为问题字段添加全文索引（用于搜索）
ALTER TABLE qa_history ADD FULLTEXT INDEX idx_question (question);
