-- Policy Guide System Database Schema
-- MySQL 8.0

CREATE DATABASE IF NOT EXISTS policy_guide CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE policy_guide;

-- 用户表
CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(200),
    role ENUM('admin', 'staff', 'viewer') DEFAULT 'viewer',
    department VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 流程节点表（冗余存储，同步 Neo4j）
CREATE TABLE process_nodes (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    type ENUM('start', 'step', 'decision', 'end') NOT NULL DEFAULT 'step',
    description TEXT,
    required_docs JSON,           -- 所需资料清单
    owner_dept VARCHAR(100),      -- 负责部门
    duration_days INT,            -- 预计时长（天）
    regulations JSON,             -- 关联法规ID列表
    sort_order INT DEFAULT 0,
    category VARCHAR(50),         -- 流程类型: open_tender/competitive_negotiation/inquiry/single_source
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_type (type),
    INDEX idx_owner (owner_dept),
    INDEX idx_category (category)
);

-- 流程节点关联表（移除外键约束，避免插入顺序问题）
CREATE TABLE node_relationships (
    id VARCHAR(36) PRIMARY KEY,
    from_node_id VARCHAR(36) NOT NULL,
    to_node_id VARCHAR(36) NOT NULL,
    relationship_type VARCHAR(50) DEFAULT 'NEXT',
    condition_text VARCHAR(500),  -- 条件说明
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_rel (from_node_id, to_node_id, relationship_type)
);

-- 法规条文表
CREATE TABLE regulations (
    id VARCHAR(36) PRIMARY KEY,
    title VARCHAR(500) NOT NULL,
    content LONGTEXT NOT NULL,
    category VARCHAR(100),
    effective_date DATE,
    expiry_date DATE,
    status ENUM('active', 'expired', 'draft') DEFAULT 'active',
    source_file VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_category (category),
    INDEX idx_status (status),
    FULLTEXT INDEX ft_content (title, content)
);

-- 节点-法规关联表
CREATE TABLE node_regulation_links (
    node_id VARCHAR(36) NOT NULL,
    regulation_id VARCHAR(36) NOT NULL,
    link_type ENUM('required', 'reference', 'related') DEFAULT 'required',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (node_id, regulation_id),
    FOREIGN KEY (node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
    FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE
);

-- 文档上传记录表
CREATE TABLE documents (
    id VARCHAR(36) PRIMARY KEY,
    filename VARCHAR(500) NOT NULL,
    original_name VARCHAR(500),
    title VARCHAR(500),
    category VARCHAR(100),
    file_size BIGINT,
    file_path VARCHAR(500),
    uploaded_by VARCHAR(36),
    status ENUM('processing', 'indexed', 'error') DEFAULT 'processing',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 问答记录表
CREATE TABLE qa_history (
    id VARCHAR(36) PRIMARY KEY,
    question TEXT NOT NULL,
    answer TEXT,
    sources JSON,                 -- 参考的法规来源
    user_id VARCHAR(36),
    response_time_ms INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_created (created_at)
);

-- 系统配置表
CREATE TABLE system_config (
    `key` VARCHAR(100) PRIMARY KEY,
    value TEXT,
    description VARCHAR(500),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 初始化管理员用户
INSERT INTO users (id, username, display_name, role, department) VALUES
('admin-001', 'admin', '系统管理员', 'admin', '系统管理');

-- 初始化示例流程数据
INSERT INTO process_nodes (id, name, type, description, required_docs, owner_dept, duration_days) VALUES
('node-001', '采购申请', 'start', '发起采购申请，填写采购需求', '["采购申请表", "需求说明"]', '采购申请部门', 1),
('node-002', '部门审批', 'step', '所在部门负责人审批', '["审批单"]', '部门负责人', 2),
('node-003', '采购办审核', 'step', '采购办公室审核采购需求', '["审核意见"]', '采购办公室', 3),
('node-004', '领导审批', 'decision', '分管领导审批（金额>=10万需上会）', '["领导批示"]', '分管领导', 2),
('node-005', '招标公告', 'end', '发布招标公告，进入采购执行阶段', '["招标公告"]', '采购执行部门', 1);

INSERT INTO node_relationships (id, from_node_id, to_node_id, relationship_type, condition_text) VALUES
('rel-001', 'node-001', 'node-002', 'NEXT', '提交申请后'),
('rel-002', 'node-002', 'node-003', 'NEXT', '审批通过后'),
('rel-003', 'node-003', 'node-004', 'NEXT', '审核通过后'),
('rel-004', 'node-004', 'node-005', 'NEXT', '领导审批通过');
