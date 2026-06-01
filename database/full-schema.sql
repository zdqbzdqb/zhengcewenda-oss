-- Policy Guide System - Complete Database Reset
-- Run: reset-db.bat

-- 1. Drop and create database
DROP DATABASE IF EXISTS policy_guide;
CREATE DATABASE policy_guide CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE policy_guide;

-- 2. Create all tables
CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(500),
    role ENUM('admin', 'staff', 'viewer') DEFAULT 'viewer',
    department VARCHAR(200),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE process_nodes (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    type ENUM('start', 'step', 'decision', 'end') NOT NULL DEFAULT 'step',
    description TEXT,
    applicable_types TEXT,
    required_docs JSON,
    owner_dept VARCHAR(100),
    duration_days INT,
    regulations JSON,
    sort_order INT DEFAULT 0,
    category VARCHAR(100) DEFAULT NULL,
    risk_description TEXT,
    detailed_description TEXT,
    required_materials JSON,
    responsible_person VARCHAR(200),
    output_documents JSON,
    quality_standards TEXT,
    common_issues JSON,
    tips TEXT,
    next_nodes JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_type (type),
    INDEX idx_owner (owner_dept),
    INDEX idx_category (category)
);

CREATE TABLE node_relationships (
    id VARCHAR(36) PRIMARY KEY,
    from_node_id VARCHAR(36) NOT NULL,
    to_node_id VARCHAR(36) NOT NULL,
    relationship_type VARCHAR(50) DEFAULT 'NEXT',
    condition_text VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (from_node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
    FOREIGN KEY (to_node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
    UNIQUE KEY unique_rel (from_node_id, to_node_id, relationship_type)
);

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

CREATE TABLE node_regulation_links (
    node_id VARCHAR(36) NOT NULL,
    regulation_id VARCHAR(36) NOT NULL,
    link_type ENUM('required', 'reference', 'related') DEFAULT 'required',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (node_id, regulation_id),
    FOREIGN KEY (node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
    FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE
);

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

CREATE TABLE qa_history (
    id VARCHAR(36) PRIMARY KEY,
    question TEXT NOT NULL,
    answer TEXT,
    sources JSON,
    user_id VARCHAR(36),
    response_time_ms INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_created (created_at)
);

CREATE TABLE system_config (
    `key` VARCHAR(100) PRIMARY KEY,
    value TEXT,
    description VARCHAR(500),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 3. Insert users
INSERT INTO users VALUES ('admin-001', 'admin', '管理员', 'admin', '系统管理', NOW(), NOW());
INSERT INTO users VALUES ('admin-002', 'manager', '采购管理', 'admin', '采购管理', NOW(), NOW());

-- 4. Insert process nodes (12 nodes for government procurement)
INSERT INTO process_nodes VALUES 
('proc-001', '采购需求提出', 'start', '需求部门根据工作需要提出采购需求，填写采购申请表，说明采购内容、数量、预算金额、使用时间等。', '["采购申请表", "需求说明书", "预算依据"]', '需求部门', 3, '["reg-001", "reg-002"]', 1, NOW(), NOW()),
('proc-002', '采购计划编制', 'step', '采购部门汇总各需求部门采购申请，编制年度/季度采购计划，报分管领导审批。', '["采购计划表", "需求汇总清单"]', '采购部门', 5, '["reg-002", "reg-003"]', 2, NOW(), NOW()),
('proc-003', '采购方式审批', 'decision', '根据采购金额和项目特点确定采购方式：公开招标（≥限额标准）、邀请招标、竞争性谈判、单一来源、询价等。', '["采购方式审批表"]', '采购部门/分管领导', 3, '["reg-003", "reg-004"]', 3, NOW(), NOW()),
('proc-004', '招标文件编制', 'step', '根据采购需求编制招标文件，包括采购需求、技术参数、商务条款、评标办法等。', '["招标文件", "采购需求书", "技术规格书", "合同范本"]', '采购部门', 7, '["reg-004", "reg-005"]', 4, NOW(), NOW()),
('proc-005', '招标公告发布', 'step', '在指定媒体发布招标公告，公告期≥20日。', '["招标公告", "招标文件"]', '采购部门', 1, '["reg-005", "reg-006"]', 5, NOW(), NOW()),
('proc-006', '供应商投标', 'step', '潜在供应商获取招标文件并编制投标文件。', '["投标文件"]', '供应商', 20, '["reg-005"]', 6, NOW(), NOW()),
('proc-007', '开标评标', 'step', '公开开标，组织评标委员会评审。', '["开标记录", "评标报告"]', '采购部门', 2, '["reg-006", "reg-007"]', 7, NOW(), NOW()),
('proc-008', '中标公示', 'step', '评标结束后公示中标结果，公示期≥1个工作日。', '["中标公示", "评标报告"]', '采购部门', 1, '["reg-006", "reg-007"]', 8, NOW(), NOW()),
('proc-009', '合同签订', 'step', '中标通知书发出后30日内签订采购合同。', '["采购合同", "中标通知书"]', '需求部门/采购部门', 10, '["reg-007", "reg-008"]', 9, NOW(), NOW()),
('proc-010', '合同履约', 'step', '供应商按照合同约定提供货物/服务/工程。', '["到货验收单"]', '需求部门/供应商', 30, '["reg-008"]', 10, NOW(), NOW()),
('proc-011', '最终验收', 'step', '采购项目完成后组织最终验收。', '["验收报告", "验收清单"]', '需求部门/采购部门', 5, '["reg-008", "reg-009"]', 11, NOW(), NOW()),
('proc-012', '资金支付', 'end', '凭验收报告、发票等凭证办理付款手续。', '["验收报告", "发票", "付款申请", "合同"]', '财务部门', 7, '["reg-009"]', 12, NOW(), NOW());

-- 5. Insert relationships
INSERT INTO node_relationships (id, from_node_id, to_node_id, relationship_type, condition_text) VALUES
('rel-001', 'proc-001', 'proc-002', 'NEXT', '采购申请审批通过后'),
('rel-002', 'proc-002', 'proc-003', 'NEXT', '采购计划审批通过后'),
('rel-003', 'proc-003', 'proc-004', 'NEXT', '采购方式确定后'),
('rel-006', 'proc-004', 'proc-005', 'NEXT', '招标文件审核通过后'),
('rel-007', 'proc-005', 'proc-006', 'NEXT', '招标公告发布后'),
('rel-008', 'proc-006', 'proc-007', 'NEXT', '投标截止后'),
('rel-009', 'proc-007', 'proc-008', 'NEXT', '评标结束后'),
('rel-010', 'proc-008', 'proc-009', 'NEXT', '公示期满无异议'),
('rel-011', 'proc-009', 'proc-010', 'NEXT', '合同签订后'),
('rel-012', 'proc-010', 'proc-011', 'NEXT', '供应商履约完成后'),
('rel-013', 'proc-011', 'proc-012', 'NEXT', '验收合格后');

-- 6. Insert regulations
INSERT INTO regulations (id, title, content, category, effective_date, status, source_file, created_at, updated_at) VALUES
('reg-001', '中华人民共和国政府采购法', '为了规范政府采购行为，提高政府采购资金的使用效益，维护国家利益和社会公共利益，保护政府采购当事人的合法权益，促进廉政建设，制定本法。在中华人民共和国境内进行的政府采购适用本法。政府采购应当遵循公开透明原则、公平竞争原则、公正原则和诚实信用原则。', '法律', '2003-01-01', 'active', NULL, NOW(), NOW()),
('reg-002', '政府采购需求管理办法', '为加强政府采购需求管理，实现政府采购科学化、规范化，制定本办法。采购需求是指采购人对采购标的的功能和质量要求，包括性能、功能、材料、结构、外观、安全、服务等内容。采购需求应当符合法律法规、政府采购政策以及国家有关规定。', '部门规章', '2021-01-01', 'active', NULL, NOW(), NOW()),
('reg-003', '政府采购货物和服务招标投标管理办法', '货物服务招标投标活动，应当遵循公开透明、公平竞争、公正和诚实信用原则。采购人应当在货物服务招标投标活动中落实节约能源、保护环境、扶持不发达地区和少数民族地区、促进中小企业发展等政府采购政策。', '部门规章', '2017-10-01', 'active', NULL, NOW(), NOW()),
('reg-004', '政府采购非招标采购方式管理办法', '采购人、采购代理机构可以采用竞争性谈判、单一来源采购方式采购：（一）招标后没有供应商投标或者没有合格标的或者重新招标未能成立的；（二）技术复杂或者性质特殊，不能确定详细规格或者具体要求的。', '部门规章', '2014-02-01', 'active', NULL, NOW(), NOW()),
('reg-005', '政府采购信息发布管理办法', '政府采购信息发布应当遵循及时、便于查阅、便于获得的原则。政府采购信息，是指在政府采购活动中公开的采购项目公告、采购文件、采购结果等信息。政府采购项目公告应当在财政部指定的媒体上发布。', '部门规章', '2020-03-01', 'active', NULL, NOW(), NOW()),
('reg-006', '政府采购评审专家管理办法', '评审专家是指经财政部门选聘，以独立身份参加政府采购评审活动的人员。评审专家应当遵守评审工作纪律，不得泄露评审情况，不得向外界透露评审情况。评审专家发现本人与参加采购活动的供应商有利害关系的，应当主动回避。', '部门规章', '2016-11-01', 'active', NULL, NOW(), NOW()),
('reg-007', '政府采购质疑和投诉办法', '供应商依法向采购人、采购代理机构提出询问和质疑，采购人、采购代理机构应当依法作出答复。供应商认为采购文件、采购过程和采购结果使自己的权益受到损害的，可以在法定期限内提出质疑。对答复不满意的可向财政部门投诉。', '部门规章', '2018-03-01', 'active', NULL, NOW(), NOW()),
('reg-008', '政府采购合同监督管理办法', '政府采购合同适用合同法。采购人和供应商之间的权利和义务，应当按照平等、自愿的原则以合同方式约定。政府采购合同应当采用书面形式。采购人可以委托采购代理机构代表其与供应商签订政府采购合同。', '部门规章', '1999-06-01', 'active', NULL, NOW(), NOW()),
('reg-009', '政府采购资金财政直接拨付管理办法', '政府采购资金实行财政直接拨付和单位支付相结合的管理制度。政府采购资金财政直接拨付是指财政部门根据采购合同和供应商提出的拨款申请，直接向供应商支付采购资金的管理制度。', '部门规章', '2001-01-01', 'active', NULL, NOW(), NOW());

-- 7. Insert node-regulation links
INSERT INTO node_regulation_links (node_id, regulation_id, link_type) VALUES
('proc-001', 'reg-001', 'reference'),
('proc-001', 'reg-002', 'required'),
('proc-002', 'reg-002', 'reference'),
('proc-002', 'reg-003', 'required'),
('proc-003', 'reg-003', 'reference'),
('proc-003', 'reg-004', 'required'),
('proc-004', 'reg-004', 'reference'),
('proc-004', 'reg-005', 'required'),
('proc-005', 'reg-005', 'required'),
('proc-006', 'reg-005', 'reference'),
('proc-007', 'reg-006', 'required'),
('proc-007', 'reg-007', 'required'),
('proc-008', 'reg-006', 'reference'),
('proc-008', 'reg-007', 'required'),
('proc-009', 'reg-007', 'reference'),
('proc-009', 'reg-008', 'required'),
('proc-010', 'reg-008', 'reference'),
('proc-011', 'reg-008', 'required'),
('proc-011', 'reg-009', 'reference'),
('proc-012', 'reg-009', 'required');

-- 8. Insert system config
INSERT INTO system_config (`key`, value, description) VALUES
('org_name', 'XX市政府采购中心', '单位名称'),
('org_level', '市级', '单位级别'),
('procurement_threshold', '100000', '公开招标限额标准（元）'),
('budget_year', '2026', '预算年度');
