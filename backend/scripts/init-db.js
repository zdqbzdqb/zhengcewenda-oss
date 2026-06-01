import mysql from 'mysql2/promise';
import { fileURLToPath } from 'url';

export async function initDatabase() {
  const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'policy_guide'
  };

  const pool = mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    multipleStatements: true
  });

  try {
    // Drop and create database
    console.log('1. Dropping database...');
    await pool.execute(`DROP DATABASE IF EXISTS \`${dbConfig.database}\``);
    console.log('2. Creating database...');
    await pool.execute(`CREATE DATABASE \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    
    const dbPool = mysql.createPool({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.database,
      charset: 'utf8mb4'
    });

    // Create tables
    console.log('3. Creating tables...');
    await dbPool.execute(`
      CREATE TABLE users (
        id VARCHAR(36) PRIMARY KEY,
        username VARCHAR(100) NOT NULL UNIQUE,
        display_name VARCHAR(500),
        role ENUM('admin', 'staff', 'viewer') DEFAULT 'viewer',
        department VARCHAR(200),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await dbPool.execute(`
      CREATE TABLE process_nodes (
        id VARCHAR(36) PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        type ENUM('start', 'step', 'decision', 'end') NOT NULL DEFAULT 'step',
        description TEXT,
        required_docs JSON,
        owner_dept VARCHAR(100),
        duration_days INT,
        regulations JSON,
        sort_order INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_type (type),
        INDEX idx_owner (owner_dept)
      )
    `);

    await dbPool.execute(`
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
      )
    `);

    await dbPool.execute(`
      CREATE TABLE regulations (
        id VARCHAR(36) PRIMARY KEY,
        title VARCHAR(500) NOT NULL,
        content LONGTEXT NOT NULL,
        category VARCHAR(100),
        effective_date DATE,
        expiry_date DATE,
        status ENUM('active', 'expired', 'draft') DEFAULT 'active',
        source_file VARCHAR(500),
        -- 条款拆分相关字段
        is_clause BOOLEAN DEFAULT FALSE,
        clause_number VARCHAR(50) DEFAULT NULL,
        chapter VARCHAR(200) DEFAULT NULL,
        parent_regulation_id VARCHAR(36) DEFAULT NULL,
        regulation_type VARCHAR(50) DEFAULT 'national',
        internal_level INT DEFAULT NULL,
        hierarchy_rank INT DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_category (category),
        INDEX idx_status (status),
        INDEX idx_is_clause (is_clause),
        INDEX idx_parent_regulation (parent_regulation_id),
        INDEX idx_clause_number (clause_number),
        FULLTEXT INDEX ft_content (title, content)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE node_regulation_links (
        node_id VARCHAR(36) NOT NULL,
        regulation_id VARCHAR(36) NOT NULL,
        link_type ENUM('required', 'reference', 'related') DEFAULT 'required',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (node_id, regulation_id),
        FOREIGN KEY (node_id) REFERENCES process_nodes(id) ON DELETE CASCADE,
        FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE
      )
    `);

    await dbPool.execute(`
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
      )
    `);

    await dbPool.execute(`
      CREATE TABLE knowledge_base (
        id VARCHAR(36) PRIMARY KEY,
        question VARCHAR(500) NOT NULL,
        answer LONGTEXT NOT NULL,
        category VARCHAR(200) DEFAULT NULL,
        regulation_id VARCHAR(36) DEFAULT NULL,
        regulation_type VARCHAR(50) DEFAULT 'national',
        internal_level INT DEFAULT NULL,
        keywords JSON DEFAULT NULL,
        procurement_type ENUM('goods','service','engineering','it','general','all') DEFAULT 'all',
        procurement_phase VARCHAR(100) DEFAULT NULL,
        priority_level INT DEFAULT 5,
        parent_id VARCHAR(36) DEFAULT NULL,
        level INT DEFAULT 0,
        sort_order INT DEFAULT 0,
        import_session VARCHAR(100) DEFAULT NULL,
        source_file VARCHAR(500) DEFAULT NULL,
        char_count INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_category (category),
        INDEX idx_regulation (regulation_id),
        INDEX idx_regulation_type (regulation_type),
        INDEX idx_internal_level (internal_level),
        INDEX idx_procurement_type (procurement_type),
        INDEX idx_phase (procurement_phase),
        INDEX idx_priority (priority_level),
        INDEX idx_parent (parent_id),
        INDEX idx_import_session (import_session),
        FULLTEXT INDEX ft_keyword (question, answer)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE policy_tags (
        id VARCHAR(64) PRIMARY KEY,
        dimension VARCHAR(50) NOT NULL,
        label VARCHAR(100) NOT NULL,
        description VARCHAR(500),
        aliases JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_dimension_label (dimension, label),
        INDEX idx_dimension (dimension)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE regulation_clause_tags (
        id VARCHAR(36) PRIMARY KEY,
        regulation_id VARCHAR(36) NOT NULL,
        parent_regulation_id VARCHAR(36),
        tag_id VARCHAR(64) NOT NULL,
        dimension VARCHAR(50) NOT NULL,
        label VARCHAR(100) NOT NULL,
        confidence DECIMAL(5,4) DEFAULT 1.0000,
        source VARCHAR(50) DEFAULT 'rule',
        evidence VARCHAR(500),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_clause_tag (regulation_id, tag_id),
        INDEX idx_regulation (regulation_id),
        INDEX idx_parent (parent_regulation_id),
        INDEX idx_tag (tag_id),
        INDEX idx_dimension_label (dimension, label)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE knowledge_chunks (
        id VARCHAR(36) PRIMARY KEY,
        regulation_id VARCHAR(36) NOT NULL,
        parent_regulation_id VARCHAR(36),
        parent_chunk_id VARCHAR(36),
        chunk_index INT NOT NULL DEFAULT 0,
        chunk_type VARCHAR(30) NOT NULL DEFAULT 'text',
        title VARCHAR(500),
        content LONGTEXT NOT NULL,
        context_header VARCHAR(1000),
        category VARCHAR(100),
        regulation_type VARCHAR(50) DEFAULT 'national',
        internal_level INT DEFAULT NULL,
        start_pos INT DEFAULT 0,
        end_pos INT DEFAULT 0,
        char_count INT DEFAULT 0,
        token_estimate INT DEFAULT 0,
        metadata JSON DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_regulation (regulation_id),
        INDEX idx_parent_regulation (parent_regulation_id),
        INDEX idx_parent_chunk (parent_chunk_id),
        INDEX idx_chunk_type (chunk_type),
        INDEX idx_regulation_type (regulation_type),
        INDEX idx_internal_level (internal_level),
        FULLTEXT INDEX ft_knowledge_chunks (title, content, context_header)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE policy_wiki_pages (
        id VARCHAR(36) PRIMARY KEY,
        source_regulation_id VARCHAR(36),
        slug VARCHAR(160) NOT NULL UNIQUE,
        title VARCHAR(500) NOT NULL,
        page_type VARCHAR(50) NOT NULL,
        summary TEXT,
        content LONGTEXT NOT NULL,
        keywords JSON DEFAULT NULL,
        keywords_text VARCHAR(1000),
        source_refs JSON DEFAULT NULL,
        out_links JSON DEFAULT NULL,
        in_links JSON DEFAULT NULL,
        status VARCHAR(30) DEFAULT 'published',
        char_count INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_source_regulation (source_regulation_id),
        INDEX idx_page_type (page_type),
        INDEX idx_status (status),
        FULLTEXT INDEX ft_policy_wiki_pages (title, summary, content, keywords_text)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE policy_wiki_page_sources (
        id VARCHAR(36) PRIMARY KEY,
        page_id VARCHAR(36) NOT NULL,
        regulation_id VARCHAR(36),
        clause_id VARCHAR(36),
        clause_number VARCHAR(50),
        source_title VARCHAR(500),
        evidence_role VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_page (page_id),
        INDEX idx_regulation (regulation_id),
        INDEX idx_clause (clause_id)
      )
    `);

    await dbPool.execute(`
      CREATE TABLE policy_wiki_relations (
        id VARCHAR(36) PRIMARY KEY,
        from_page_id VARCHAR(36) NOT NULL,
        to_page_id VARCHAR(36) NOT NULL,
        relation_type VARCHAR(50) NOT NULL,
        confidence DECIMAL(5,4) DEFAULT 0.8000,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_relation (from_page_id, to_page_id, relation_type),
        INDEX idx_from (from_page_id),
        INDEX idx_to (to_page_id),
        INDEX idx_type (relation_type)
      )
    `);

    await dbPool.execute(`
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
      )
    `);

    await dbPool.execute(`
      CREATE TABLE system_config (
        \`key\` VARCHAR(100) PRIMARY KEY,
        value TEXT,
        description VARCHAR(500),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // Insert users
    console.log('4. Inserting users...');
    await dbPool.execute("INSERT INTO users (id, username, display_name, role, department) VALUES ('admin-001', 'admin', '管理员', 'admin', '系统管理')");
    await dbPool.execute("INSERT INTO users (id, username, display_name, role, department) VALUES ('admin-002', 'manager', '采购管理', 'admin', '采购管理')");

    // Insert process nodes
    console.log('5. Inserting process nodes...');
    const nodes = [
      ['proc-001', '采购需求提出', 'start', '需求部门根据工作需要提出采购需求，填写采购申请表，说明采购内容、数量、预算金额、使用时间等。', '["采购申请表", "需求说明书", "预算依据"]', '需求部门', 3, '["reg-001", "reg-002"]', 1],
      ['proc-002', '采购计划编制', 'step', '采购部门汇总各需求部门采购申请，编制年度/季度采购计划，报分管领导审批。', '["采购计划表", "需求汇总清单"]', '采购部门', 5, '["reg-002", "reg-003"]', 2],
      ['proc-003', '采购方式审批', 'decision', '根据采购金额和项目特点确定采购方式：公开招标（≥限额标准）、邀请招标、竞争性谈判、单一来源、询价等。', '["采购方式审批表"]', '采购部门/分管领导', 3, '["reg-003", "reg-004"]', 3],
      ['proc-004', '招标文件编制', 'step', '根据采购需求编制招标文件，包括采购需求、技术参数、商务条款、评标办法等。', '["招标文件", "采购需求书", "技术规格书", "合同范本"]', '采购部门', 7, '["reg-004", "reg-005"]', 4],
      ['proc-005', '招标公告发布', 'step', '在指定媒体发布招标公告，公告期≥20日。', '["招标公告", "招标文件"]', '采购部门', 1, '["reg-005", "reg-006"]', 5],
      ['proc-006', '供应商投标', 'step', '潜在供应商获取招标文件并编制投标文件。', '["投标文件"]', '供应商', 20, '["reg-005"]', 6],
      ['proc-007', '开标评标', 'step', '公开开标，组织评标委员会评审。', '["开标记录", "评标报告"]', '采购部门', 2, '["reg-006", "reg-007"]', 7],
      ['proc-008', '中标公示', 'step', '评标结束后公示中标结果，公示期≥1个工作日。', '["中标公示", "评标报告"]', '采购部门', 1, '["reg-006", "reg-007"]', 8],
      ['proc-009', '合同签订', 'step', '中标通知书发出后30日内签订采购合同。', '["采购合同", "中标通知书"]', '需求部门/采购部门', 10, '["reg-007", "reg-008"]', 9],
      ['proc-010', '合同履约', 'step', '供应商按照合同约定提供货物/服务/工程。', '["到货验收单"]', '需求部门/供应商', 30, '["reg-008"]', 10],
      ['proc-011', '最终验收', 'step', '采购项目完成后组织最终验收。', '["验收报告", "验收清单"]', '需求部门/采购部门', 5, '["reg-008", "reg-009"]', 11],
      ['proc-012', '资金支付', 'end', '凭验收报告、发票等凭证办理付款手续。', '["验收报告", "发票", "付款申请", "合同"]', '财务部门', 7, '["reg-009"]', 12]
    ];
    
    for (const node of nodes) {
      await dbPool.execute(`
        INSERT INTO process_nodes (id, name, type, description, required_docs, owner_dept, duration_days, regulations, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, node);
    }

    // Insert relationships
    console.log('6. Inserting relationships...');
    const rels = [
      ['rel-001', 'proc-001', 'proc-002', 'NEXT', '采购申请审批通过后'],
      ['rel-002', 'proc-002', 'proc-003', 'NEXT', '采购计划审批通过后'],
      ['rel-003', 'proc-003', 'proc-004', 'NEXT', '采购方式确定后'],
      ['rel-006', 'proc-004', 'proc-005', 'NEXT', '招标文件审核通过后'],
      ['rel-007', 'proc-005', 'proc-006', 'NEXT', '招标公告发布后'],
      ['rel-008', 'proc-006', 'proc-007', 'NEXT', '投标截止后'],
      ['rel-009', 'proc-007', 'proc-008', 'NEXT', '评标结束后'],
      ['rel-010', 'proc-008', 'proc-009', 'NEXT', '公示期满无异议'],
      ['rel-011', 'proc-009', 'proc-010', 'NEXT', '合同签订后'],
      ['rel-012', 'proc-010', 'proc-011', 'NEXT', '供应商履约完成后'],
      ['rel-013', 'proc-011', 'proc-012', 'NEXT', '验收合格后']
    ];
    
    for (const rel of rels) {
      await dbPool.execute(`
        INSERT INTO node_relationships (id, from_node_id, to_node_id, relationship_type, condition_text)
        VALUES (?, ?, ?, ?, ?)
      `, rel);
    }

    // Insert regulations
    console.log('7. Inserting regulations...');
    const regs = [
      ['reg-001', '中华人民共和国政府采购法', '为了规范政府采购行为，提高政府采购资金的使用效益，维护国家利益和社会公共利益，保护政府采购当事人的合法权益，促进廉政建设，制定本法。在中华人民共和国境内进行的政府采购适用本法。政府采购应当遵循公开透明原则、公平竞争原则、公正原则和诚实信用原则。', '法律', '2003-01-01'],
      ['reg-002', '政府采购需求管理办法', '为加强政府采购需求管理，实现政府采购科学化、规范化，制定本办法。采购需求是指采购人对采购标的的功能和质量要求，包括性能、功能、材料、结构、外观、安全、服务等内容。', '部门规章', '2021-01-01'],
      ['reg-003', '政府采购货物和服务招标投标管理办法', '货物服务招标投标活动，应当遵循公开透明、公平竞争、公正和诚实信用原则。采购人应当在货物服务招标投标活动中落实节约能源、保护环境等政府采购政策。', '部门规章', '2017-10-01'],
      ['reg-004', '政府采购非招标采购方式管理办法', '采购人、采购代理机构可以采用竞争性谈判、单一来源采购方式采购：（一）招标后没有供应商投标或者没有合格标的或者重新招标未能成立的；（二）技术复杂或者性质特殊，不能确定详细规格或者具体要求的。', '部门规章', '2014-02-01'],
      ['reg-005', '政府采购信息发布管理办法', '政府采购信息发布应当遵循及时、便于查阅、便于获得的原则。政府采购信息，是指在政府采购活动中公开的采购项目公告、采购文件、采购结果等信息。', '部门规章', '2020-03-01'],
      ['reg-006', '政府采购评审专家管理办法', '评审专家是指经财政部门选聘，以独立身份参加政府采购评审活动的人员。评审专家应当遵守评审工作纪律，不得泄露评审情况。', '部门规章', '2016-11-01'],
      ['reg-007', '政府采购质疑和投诉办法', '供应商依法向采购人、采购代理机构提出询问和质疑，采购人、采购代理机构应当依法作出答复。供应商认为采购文件、采购过程和采购结果使自己的权益受到损害的，可以在法定期限内提出质疑。', '部门规章', '2018-03-01'],
      ['reg-008', '政府采购合同监督管理办法', '政府采购合同适用合同法。采购人和供应商之间的权利和义务，应当按照平等、自愿的原则以合同方式约定。政府采购合同应当采用书面形式。', '部门规章', '1999-06-01'],
      ['reg-009', '政府采购资金财政直接拨付管理办法', '政府采购资金实行财政直接拨付和单位支付相结合的管理制度。财政直接拨付是指财政部门根据采购合同和供应商提出的拨款申请，直接向供应商支付采购资金。', '部门规章', '2001-01-01']
    ];
    
    for (const reg of regs) {
      await dbPool.execute(`
        INSERT INTO regulations (id, title, content, category, effective_date)
        VALUES (?, ?, ?, ?, ?)
      `, reg);
    }

    // Insert links
    console.log('8. Inserting node-regulation links...');
    const links = [
      ['proc-001', 'reg-001', 'reference'],
      ['proc-001', 'reg-002', 'required'],
      ['proc-002', 'reg-002', 'reference'],
      ['proc-002', 'reg-003', 'required'],
      ['proc-003', 'reg-003', 'reference'],
      ['proc-003', 'reg-004', 'required'],
      ['proc-004', 'reg-004', 'reference'],
      ['proc-004', 'reg-005', 'required'],
      ['proc-005', 'reg-005', 'required'],
      ['proc-006', 'reg-005', 'reference'],
      ['proc-007', 'reg-006', 'required'],
      ['proc-007', 'reg-007', 'required'],
      ['proc-008', 'reg-006', 'reference'],
      ['proc-008', 'reg-007', 'required'],
      ['proc-009', 'reg-007', 'reference'],
      ['proc-009', 'reg-008', 'required'],
      ['proc-010', 'reg-008', 'reference'],
      ['proc-011', 'reg-008', 'required'],
      ['proc-011', 'reg-009', 'reference'],
      ['proc-012', 'reg-009', 'required']
    ];
    
    for (const link of links) {
      await dbPool.execute(`
        INSERT INTO node_regulation_links (node_id, regulation_id, link_type)
        VALUES (?, ?, ?)
      `, link);
    }

    // Insert config
    console.log('9. Inserting system config...');
    await dbPool.execute("INSERT INTO system_config (`key`, value, description) VALUES ('org_name', 'XX市政府采购中心', '单位名称')");
    await dbPool.execute("INSERT INTO system_config (`key`, value, description) VALUES ('org_level', '市级', '单位级别')");
    await dbPool.execute("INSERT INTO system_config (`key`, value, description) VALUES ('procurement_threshold', '100000', '公开招标限额标准（元）')");
    await dbPool.execute("INSERT INTO system_config (`key`, value, description) VALUES ('budget_year', '2026', '预算年度')");

    console.log('✅ Database initialized successfully!');
    console.log('   - 12 process nodes');
    console.log('   - 9 regulations');
    console.log('   - 11 relationships');
    console.log('   - 20 node-regulation links');
    
    await dbPool.end();
  } catch (error) {
    console.error('Error:', error.message);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  initDatabase();
}
