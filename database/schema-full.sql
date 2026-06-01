-- Policy Guide System Database Schema - Full Version
-- MySQL 8.0

CREATE DATABASE IF NOT EXISTS policy_guide CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE policy_guide;

-- 用户表
CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(200),
    role ENUM('admin', 'staff', 'viewer') DEFAULT 'viewer',
    department VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 流程节点表
CREATE TABLE process_nodes (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    type ENUM('start', 'step', 'decision', 'end') NOT NULL DEFAULT 'step',
    description TEXT,
    required_docs JSON,           -- 所需资料清单
    owner_dept VARCHAR(100),      -- 负责部门
    duration_days INT,            -- 预计时长（天）
    regulations JSON,             -- 关联法规ID列表
    applicable_types TEXT,        -- 适用的采购类型
    sort_order INT DEFAULT 0,
    category VARCHAR(100) DEFAULT NULL,  -- 分类/采购方式
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_type (type),
    INDEX idx_owner (owner_dept)
);

-- 流程节点关联表
CREATE TABLE node_relationships (
    id VARCHAR(36) PRIMARY KEY,
    from_node_id VARCHAR(36) NOT NULL,
    to_node_id VARCHAR(36) NOT NULL,
    relationship_type VARCHAR(50) DEFAULT 'NEXT',
    condition_text VARCHAR(500),  -- 条件说明
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (from_node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
    FOREIGN KEY (to_node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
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

-- 知识库表（存储RAG检索用的问答对和摘要）
CREATE TABLE IF NOT EXISTS knowledge_base (
    id VARCHAR(36) PRIMARY KEY,
    question VARCHAR(500) NOT NULL COMMENT '问题/标题',
    answer LONGTEXT NOT NULL COMMENT '答案/内容摘要',
    category VARCHAR(200) DEFAULT NULL COMMENT '所属分类',
    regulation_id VARCHAR(36) DEFAULT NULL COMMENT '关联法规ID',
    keywords JSON DEFAULT NULL COMMENT '关键词数组',
    procurement_type ENUM('goods','service','engineering','it','general','all') DEFAULT 'all',
    procurement_phase VARCHAR(100) DEFAULT NULL COMMENT '采购阶段',
    priority_level INT DEFAULT 5 COMMENT '优先级',
    char_count INT DEFAULT 0 COMMENT '字符数',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_category (category),
    INDEX idx_procurement_type (procurement_type),
    INDEX idx_phase (procurement_phase),
    INDEX idx_priority (priority_level),
    FULLTEXT INDEX ft_keyword (question, answer)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 法规导入任务表
CREATE TABLE IF NOT EXISTS import_tasks (
    id VARCHAR(36) PRIMARY KEY,
    file_name VARCHAR(500) NOT NULL,
    file_size BIGINT DEFAULT 0,
    total_chars INT DEFAULT 0,
    total_chunks INT DEFAULT 0,
    processed_chunks INT DEFAULT 0,
    task_status ENUM('pending','parsing','chunking','processing','importing','completed','failed') DEFAULT 'pending',
    parsed_structure JSON DEFAULT NULL,
    chunk_config JSON DEFAULT NULL,
    result_data JSON DEFAULT NULL,
    error_message TEXT DEFAULT NULL,
    created_by VARCHAR(36) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    completed_at TIMESTAMP NULL,
    INDEX idx_status (task_status),
    INDEX idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 初始化管理员用户
-- ============================================
INSERT INTO users (id, username, display_name, role, department) VALUES
('admin-001', 'admin', '系统管理员', 'admin', '系统管理'),
('admin-002', 'manager', '采购管理员', 'admin', '采购管理');

-- ============================================
-- 实际政府采购流程数据（示例）
-- ============================================
INSERT INTO process_nodes (id, name, type, description, required_docs, owner_dept, duration_days, regulations, sort_order) VALUES
('proc-001', '采购需求提出', 'start', '需求部门根据工作需要提出采购需求，填写采购申请表，说明采购内容、数量、预算金额、使用时间等。', '["采购申请表", "需求说明书", "预算依据"]', '需求部门', 3, '["reg-001", "reg-002"]', 1),
('proc-002', '采购计划编制', 'step', '采购部门汇总各需求部门采购申请，编制年度/季度采购计划，报分管领导审批。', '["采购计划表", "需求汇总清单"]', '采购部门', 5, '["reg-002", "reg-003"]', 2),
('proc-003', '采购方式审批', 'decision', '根据采购金额和项目特点确定采购方式：公开招标（≥限额标准）、邀请招标、竞争性谈判、单一来源、询价等。', '["采购方式审批表", "专家论证意见（必要时）"]', '采购部门/分管领导', 3, '["reg-003", "reg-004"]', 3),
('proc-004', '招标文件编制', 'step', '根据采购需求编制招标文件，包括采购需求、技术参数、商务条款、评标办法等。', '["招标文件", "采购需求书", "技术规格书", "合同范本"]', '采购部门', 7, '["reg-004", "reg-005"]', 4),
('proc-005', '招标公告发布', 'step', '在指定媒体（中国政府采购网、省级政府采购监管平台）发布招标公告，公告期≥20日。', '["招标公告", "招标文件"]', '采购部门', 1, '["reg-005", "reg-006"]', 5),
('proc-006', '供应商投标', 'step', '潜在供应商获取招标文件并编制投标文件，在规定时间内递交投标文件。', '["投标文件"]', '供应商', 20, '["reg-005"]', 6),
('proc-007', '开标评标', 'step', '在规定时间和地点公开开标，组织评标委员会按招标文件规定的评标办法进行评审。', '["开标记录", "评标报告", "专家评标意见"]', '采购部门', 2, '["reg-006", "reg-007"]', 7),
('proc-008', '中标公示', 'step', '评标结束后，在原公告媒体公示中标结果，公示期≥1个工作日。', '["中标公示", "评标报告"]', '采购部门', 1, '["reg-006", "reg-007"]', 8),
('proc-009', '合同签订', 'step', '中标通知书发出后30日内，与中标供应商签订采购合同，合同内容应与招标文件和中标文件一致。', '["采购合同", "中标通知书"]', '需求部门/采购部门', 10, '["reg-007", "reg-008"]', 9),
('proc-010', '合同履约', 'step', '供应商按照合同约定提供货物/服务/工程，需求部门进行阶段性验收和检查。', '["到货验收单", "阶段性验收报告"]', '需求部门/供应商', 30, '["reg-008"]', 10),
('proc-011', '最终验收', 'step', '采购项目完成后，组织最终验收，出具验收报告，作为付款依据。', '["验收报告", "验收清单"]', '需求部门/采购部门', 5, '["reg-008", "reg-009"]', 11),
('proc-012', '资金支付', 'end', '凭验收报告、发票等凭证，按合同约定办理付款手续，财政资金支付需通过国库集中支付系统。', '["验收报告", "发票", "付款申请", "合同"]', '财务部门', 7, '["reg-009"]', 12);

-- 流程节点关联
INSERT INTO node_relationships (id, from_node_id, to_node_id, relationship_type, condition_text) VALUES
('rel-001', 'proc-001', 'proc-002', 'NEXT', '采购申请审批通过后'),
('rel-002', 'proc-002', 'proc-003', 'NEXT', '采购计划审批通过后'),
('rel-003', 'proc-003', 'proc-004', 'NEXT', '采购方式确定后'),
('rel-004', 'proc-003', 'proc-004', 'ALTERNATIVE', '竞争性谈判/单一来源方式'),
('rel-005', 'proc-004', 'proc-005', 'NEXT', '招标文件审核通过后'),
('rel-006', 'proc-005', 'proc-006', 'NEXT', '招标公告发布后'),
('rel-007', 'proc-006', 'proc-007', 'NEXT', '投标截止后'),
('rel-008', 'proc-007', 'proc-008', 'NEXT', '评标结束后'),
('rel-009', 'proc-008', 'proc-009', 'NEXT', '公示期满无异议'),
('rel-010', 'proc-009', 'proc-010', 'NEXT', '合同签订后'),
('rel-011', 'proc-010', 'proc-011', 'NEXT', '供应商履约完成后'),
('rel-012', 'proc-011', 'proc-012', 'NEXT', '验收合格后');

-- ============================================
-- 政府采购法规数据
-- ============================================
INSERT INTO regulations (id, title, content, category, effective_date, status) VALUES
('reg-001', '中华人民共和国政府采购法', '第一条 为了规范政府采购行为，提高政府采购资金的使用效益，维护国家利益和社会公共利益，保护政府采购当事人的合法权益，促进廉政建设，制定本法。\n\n第二条 在中华人民共和国境内进行的政府采购适用本法。\n\n第三条 政府采购应当遵循公开透明原则、公平竞争原则、公正原则和诚实信用原则。\n\n第四条 政府采购工程进行招标投标的，适用招标投标法。\n\n第五条 任何单位和个人不得采用任何方式，阻挠和限制供应商自由进入本地区和本行业的政府采购市场。', '法律', '2003-01-01', 'active'),
('reg-002', '政府采购需求管理办法', '第一条 为加强政府采购需求管理，实现政府采购科学化、规范化，根据《中华人民共和国政府采购法》《中华人民共和国政府采购法实施条例》等法律法规，制定本办法。\n\n第二条 采购需求是指采购人对采购标的的功能和质量要求，包括性能、功能、材料、结构、外观、安全、服务等内容。\n\n第三条 采购需求应当符合法律法规、政府采购政策以及国家有关规定，执行国家和地方标准。\n\n第四条 采购人应当按照厉行节约反对浪费的原则，科学合理确定采购需求，不得超标准采购。', '部门规章', '2021-01-01', 'active'),
('reg-003', '政府采购货物和服务招标投标管理办法', '第四条 货物服务招标投标活动，应当遵循公开透明、公平竞争、公正和诚实信用原则。\n\n第五条 采购人应当在货物服务招标投标活动中落实节约能源、保护环境、扶持不发达地区和少数民族地区、促进中小企业发展等政府采购政策。\n\n第六条 采购人应当按照行政事业单位内部控制规范要求，建立健全本单位政府采购内部控制制度。', '部门规章', '2017-10-01', 'active'),
('reg-004', '政府采购非招标采购方式管理办法', '第三条 采购人、采购代理机构采购以下货物、工程和服务之一的，可以采用竞争性谈判、单一来源采购方式采购；采购货物的，还可以采用询价采购方式：\n（一）招标后没有供应商投标或者没有合格标的或者重新招标未能成立的；\n（二）技术复杂或者性质特殊，不能确定详细规格或者具体要求的；\n（三）采用招标所需时间不能满足用户紧急需要的；\n（四）不能事先计算出价格总额的。', '部门规章', '2014-02-01', 'active'),
('reg-005', '政府采购信息发布管理办法', '第三条 政府采购信息发布应当遵循及时、便于查阅、便于获得的原则。\n\n第四条 政府采购信息，是指在政府采购活动中公开的采购项目公告、采购文件、采购结果等信息。\n\n第五条 财政部负责全国政府采购信息发布的监督管理工作。\n\n第六条 政府采购项目公告应当在财政部指定的媒体上发布。', '部门规章', '2020-03-01', 'active'),
('reg-006', '政府采购评审专家管理办法', '第三条 本办法所称评审专家，是指经财政部门选聘，以独立身份参加政府采购评审活动的人员。\n\n第四条 评审专家应当遵守评审工作纪律，不得泄露评审情况，不得向外界透露评审情况。\n\n第五条 评审专家发现本人与参加采购活动的供应商有利害关系的，应当主动回避。', '部门规章', '2016-11-01', 'active'),
('reg-007', '政府采购质疑和投诉办法', '第三条 供应商依法向采购人、采购代理机构提出询问和质疑，采购人、采购代理机构应当依法作出答复。\n\n第四条 供应商认为采购文件、采购过程和采购结果使自己的权益受到损害的，可以在法定期限内提出质疑。\n\n第五条 质疑供应商对采购人、采购代理机构的答复不满意或者采购人、采购代理机构未在规定时间内作出答复的，可以在法定期限内向财政部门投诉。', '部门规章', '2018-03-01', 'active'),
('reg-008', '政府采购合同监督管理办法', '第三条 政府采购合同适用合同法。采购人和供应商之间的权利和义务，应当按照平等、自愿的原则以合同方式约定。\n\n第四条 政府采购合同应当采用书面形式。\n\n第五条 采购人可以委托采购代理机构代表其与供应商签订政府采购合同。', '部门规章', '1999-06-01', 'active'),
('reg-009', '政府采购资金财政直接拨付管理办法', '第三条 政府采购资金实行财政直接拨付和单位支付相结合的管理制度。\n\n第四条 政府采购资金财政直接拨付是指财政部门根据采购合同和供应商提出的拨款申请，直接向供应商支付采购资金的管理制度。\n\n第五条 财政部门应当建立健全政府采购资金管理制度，加强资金监管。', '部门规章', '2001-01-01', 'active');

-- ============================================
-- 节点-法规关联（重要法规在节点中的引用）
-- ============================================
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

-- ============================================
-- 初始化系统配置
-- ============================================
INSERT INTO system_config (`key`, value, description) VALUES
('org_name', 'XX市政府采购中心', '单位名称'),
('org_level', '市级', '单位级别'),
('procurement_threshold', '100000', '公开招标限额标准（元）'),
('budget_year', '2026', '预算年度');
