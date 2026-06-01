-- 法规版本管理迁移脚本
-- 添加版本控制、修订历史和状态管理功能

USE policy_guide;

-- 添加版本管理字段到 regulations 表
ALTER TABLE regulations
  ADD COLUMN version VARCHAR(50) DEFAULT '1.0' COMMENT '版本号',
  ADD COLUMN status ENUM('active', 'revised', 'abolished') DEFAULT 'active' COMMENT '状态：生效中/已修订/已废止',
  ADD COLUMN effective_date_v2 DATE COMMENT '生效日期（版本管理）',
  ADD COLUMN superseded_by INT COMMENT '被哪个版本替代（regulations.id）',
  ADD COLUMN revision_notes TEXT COMMENT '修订说明';

-- 添加索引以提升查询性能
CREATE INDEX idx_regulations_status ON regulations(status);
CREATE INDEX idx_regulations_version ON regulations(version);
CREATE INDEX idx_regulations_superseded_by ON regulations(superseded_by);

-- 更新现有数据：所有现有法规默认为生效中状态，版本号为 1.0
UPDATE regulations
SET status = 'active',
    version = '1.0'
WHERE status IS NULL OR version IS NULL;

-- 创建法规版本关联表（用于追踪同一法规的不同版本）
CREATE TABLE IF NOT EXISTS regulation_versions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    regulation_id VARCHAR(36) NOT NULL COMMENT '法规ID',
    version VARCHAR(50) NOT NULL COMMENT '版本号',
    status ENUM('active', 'revised', 'abolished') DEFAULT 'active' COMMENT '状态',
    effective_date DATE COMMENT '生效日期',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE,
    INDEX idx_regulation_id (regulation_id),
    INDEX idx_version (version),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='法规版本追踪表';

-- 创建法规修订历史表
CREATE TABLE IF NOT EXISTS regulation_changelog (
    id INT AUTO_INCREMENT PRIMARY KEY,
    regulation_id VARCHAR(36) NOT NULL COMMENT '法规ID',
    old_version VARCHAR(50) COMMENT '旧版本号',
    new_version VARCHAR(50) COMMENT '新版本号',
    change_type ENUM('created', 'revised', 'abolished', 'restored') NOT NULL COMMENT '变更类型',
    change_description TEXT COMMENT '变更说明',
    changed_by VARCHAR(36) COMMENT '操作人ID',
    changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE,
    INDEX idx_regulation_id (regulation_id),
    INDEX idx_change_type (change_type),
    INDEX idx_changed_at (changed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='法规修订历史记录表';

-- 为现有法规创建初始版本记录
INSERT INTO regulation_versions (regulation_id, version, status, effective_date)
SELECT id, version, status, effective_date
FROM regulations
WHERE id NOT IN (SELECT regulation_id FROM regulation_versions);

-- 为现有法规创建初始变更日志
INSERT INTO regulation_changelog (regulation_id, new_version, change_type, change_description)
SELECT id, version, 'created', CONCAT('初始版本：', title)
FROM regulations
WHERE id NOT IN (SELECT regulation_id FROM regulation_changelog WHERE change_type = 'created');
