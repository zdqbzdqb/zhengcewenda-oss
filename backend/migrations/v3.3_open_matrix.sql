-- 采购系统 v3.3: 开放式类型×方式 + 法规变更检测
-- 运行方式: mysql -u root -p policy_guide < migrations/v3.3_open_matrix.sql

-- 1. 采购类型表
CREATE TABLE IF NOT EXISTS procurement_types (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL COMMENT '类型名称，如：物资采购、服务采购、工程采购...',
    code VARCHAR(50) NOT NULL UNIQUE COMMENT '编码，如：goods, service...',
    description VARCHAR(500),
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. 采购方式表
CREATE TABLE IF NOT EXISTS procurement_methods (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL COMMENT '方式名称，如：公开招标、竞争性谈判...',
    code VARCHAR(50) NOT NULL UNIQUE COMMENT '编码，如：open_tender, competitive_negotiation...',
    description VARCHAR(500),
    applicable_types JSON COMMENT '适用的采购类型ID列表',
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. 法规变更记录表
CREATE TABLE IF NOT EXISTS regulation_changelog (
    id VARCHAR(36) PRIMARY KEY,
    regulation_id VARCHAR(36) COMMENT '关联的法规ID',
    document_id VARCHAR(36) COMMENT '来源文档ID',
    change_type ENUM('add', 'update', 'delete', 'conflict') NOT NULL COMMENT '变更类型',
    title VARCHAR(500) COMMENT '法规标题',
    content_summary TEXT COMMENT '变更内容摘要',
    old_version TEXT COMMENT '旧版本内容摘要',
    new_version TEXT COMMENT '新版本内容摘要',
    detected_types JSON COMMENT '检测到的采购类型',
    detected_methods JSON COMMENT '检测到的采购方式',
    status ENUM('pending', 'approved', 'rejected', 'merged') DEFAULT 'pending' COMMENT '审核状态',
    reviewed_by VARCHAR(36),
    reviewed_at TIMESTAMP NULL,
    review_notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. 如果 applicable_types 列已存在则添加索引（兼容性检查）
-- 如果列不存在，先添加列再索引
SET @exist := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'process_nodes' AND COLUMN_NAME = 'applicable_types');
SET @sqlstmt := IF(@exist > 0, 'ALTER TABLE process_nodes ADD INDEX idx_applicable_types (applicable_types(100))', 'SELECT 1');
PREPARE stmt FROM @sqlstmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 5. 初始化默认采购类型（将来从法规导入时扩展）
INSERT INTO procurement_types (id, name, code, description, sort_order) VALUES
    ('type-goods', '物资采购', 'goods', '办公设备、办公用品、物资等采购', 1),
    ('type-service', '服务采购', 'service', '咨询服务、物业服务、中介服务等', 2),
    ('type-engineering', '工程采购', 'engineering', '工程建设、装修工程、维修工程等', 3),
    ('type-it', 'IT采购', 'it', '软件、硬件、网络设备、信息化系统等', 4)
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- 6. 初始化默认采购方式
INSERT INTO procurement_methods (id, name, code, description, applicable_types, sort_order) VALUES
    ('method-open_tender', '公开招标', 'open_tender', '面向所有合格供应商公开招标', '["type-goods","type-service","type-engineering","type-it"]', 1),
    ('method-invite_tender', '邀请招标', 'invite_tender', '邀请特定供应商投标', '["type-goods","type-service","type-engineering","type-it"]', 2),
    ('method-competitive_negotiation', '竞争性谈判', 'competitive_negotiation', '与多家供应商谈判择优', '["type-goods","type-service","type-engineering","type-it"]', 3),
    ('method-inquiry', '询价采购', 'inquiry', '向供应商询价比较', '["type-goods"]', 4),
    ('method-single_source', '单一来源', 'single_source', '只能从唯一供应商采购', '["type-goods","type-service","type-engineering","type-it"]', 5)
ON DUPLICATE KEY UPDATE name=VALUES(name);

SELECT 'v3.3 migration completed' AS status;
