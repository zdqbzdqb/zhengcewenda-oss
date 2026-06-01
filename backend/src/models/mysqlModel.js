import mysql from 'mysql2/promise';

// MySQL 连接池
let pool = null;

export async function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'policy_guide system',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4'
    });
  }
  return pool;
}

// 测试连接
export async function testConnection() {
  try {
    const pool = await getPool();
    const [rows] = await pool.execute('SELECT 1 as test');
    console.log('✅ MySQL connected successfully');
    return true;
  } catch (error) {
    console.error('❌ MySQL connection failed:', error.message);
    return false;
  }
}

// ========== 流程图相关（替代 Neo4j）===========

export const graphRepository = {
  // 获取所有节点（支持按采购类型过滤）
  async getAllNodes(procurementType = null) {
    const pool = await getPool();
    let sql = 'SELECT * FROM process_nodes';
    let params = [];
    
    if (procurementType) {
      // 过滤适用类型（包含该类型或为空/NULL表示所有类型适用）
      sql += ' WHERE (applicable_types LIKE ? OR applicable_types IS NULL OR applicable_types = "")';
      params.push(`%${procurementType}%`);
    }
    
    sql += ' ORDER BY sort_order, created_at';
    const [rows] = await pool.execute(sql, params);
    
    // 修复 JSON 字段解析
    return rows.map(row => {
      let required_docs = row.required_docs;
      let regulations = row.regulations;
      let risk_description = row.risk_description;
      let required_materials = row.required_materials;
      let output_documents = row.output_documents;
      let common_issues = row.common_issues;
      
      // 解析所有 JSON 字段
      const parseJson = (val, defaultVal = []) => {
        if (val === null || val === undefined) return defaultVal;
        if (typeof val === 'string') {
          try { return JSON.parse(val); } catch { return defaultVal; }
        }
        return Array.isArray(val) ? val : defaultVal;
      };
      
      return {
        ...row,
        required_docs: parseJson(required_docs),
        regulations: parseJson(regulations),
        risk_description: risk_description || '',
        detailed_description: row.detailed_description || '',
        required_materials: parseJson(required_materials),
        responsible_person: row.responsible_person || '',
        output_documents: parseJson(output_documents),
        quality_standards: row.quality_standards || '',
        common_issues: parseJson(common_issues),
        tips: row.tips || ''
      };
    });
  },

  // 获取节点关系
  async getRelationships() {
    const pool = await getPool();
    const [rows] = await pool.execute('SELECT * FROM node_relationships');
    return rows;
  },

  // 获取完整流程图
  async getProcessFlow(procurementType = null) {
    const nodes = await this.getAllNodes(procurementType);
    const relationships = await this.getRelationships();
    
    // 构建节点 Map
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    
    // 构建流程结构
    const result = nodes.map(node => {
      const outgoing = relationships
        .filter(r => r.from_node_id === node.id)
        .map(r => ({
          to_node_id: r.to_node_id,
          to_node: nodeMap.get(r.to_node_id),
          relationship: r.relationship_type,
          condition: r.condition_text
        }));
      
      const incoming = relationships
        .filter(r => r.to_node_id === node.id)
        .map(r => ({
          from_node_id: r.from_node_id,
          from_node: nodeMap.get(r.from_node_id),
          relationship: r.relationship_type
        }));
      
      return {
        ...node,
        next_nodes: outgoing.map(o => ({
          id: o.to_node_id,
          name: o.to_node?.name,
          relationship: o.relationship,
          condition: o.condition
        })),
        previous_nodes: incoming.map(i => ({
          id: i.from_node_id,
          name: i.from_node?.name,
          relationship: i.relationship
        }))
      };
    });
    
    return result;
  },

  // 获取单个节点详情
  async getNodeById(nodeId) {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM process_nodes WHERE id = ?',
      [nodeId]
    );
    
    if (rows.length === 0) return null;
    
    const node = rows[0];
    // MySQL JSON 类型自动解析
    node.required_docs = node.required_docs || [];
    node.regulations = node.regulations || [];
    
    // 直接读取next_nodes列（JSON字符串）
    if (node.next_nodes && typeof node.next_nodes === 'string') {
      try {
        node.next_nodes = JSON.parse(node.next_nodes);
      } catch(e) {
        node.next_nodes = [];
      }
    } else {
      node.next_nodes = node.next_nodes || [];
    }
    
    return node;
  },

  // 创建节点
  async createNode(nodeData) {
    const pool = await getPool();
    const id = nodeData.id || `node-${Date.now()}`;
    
    const toJson = (val, defaultVal = '[]') => {
      if (val === undefined || val === null) return defaultVal;
      return typeof val === 'string' ? val : JSON.stringify(val);
    };
    
    await pool.execute(
      `INSERT INTO process_nodes 
       (id, name, type, description, required_docs, owner_dept, duration_days, regulations, sort_order, category, 
        risk_description, detailed_description, required_materials, responsible_person, output_documents, quality_standards, common_issues, tips)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        nodeData.name,
        nodeData.type || 'step',
        nodeData.description,
        toJson(nodeData.required_docs),
        nodeData.owner_dept,
        nodeData.duration_days || 0,
        toJson(nodeData.regulations),
        nodeData.sort_order || 0,
        nodeData.category || '',
        nodeData.risk_description || '',
        nodeData.detailed_description || '',
        toJson(nodeData.required_materials),
        nodeData.responsible_person || '',
        toJson(nodeData.output_documents),
        nodeData.quality_standards || '',
        toJson(nodeData.common_issues),
        nodeData.tips || ''
      ]
    );
    
    return { id, ...nodeData };
  },

  // 更新节点（完整版，支持所有详情字段）
  async updateNode(nodeId, nodeData) {
    const pool = await getPool();
    
    const toJson = (val, defaultVal = '[]') => {
      if (val === undefined || val === null) return defaultVal;
      return typeof val === 'string' ? val : JSON.stringify(val);
    };
    
    await pool.execute(
      `UPDATE process_nodes SET 
       name = ?, type = ?, description = ?, required_docs = ?, 
       owner_dept = ?, duration_days = ?, regulations = ?, sort_order = ?, category = ?,
       risk_description = ?, detailed_description = ?, required_materials = ?, 
       responsible_person = ?, output_documents = ?, quality_standards = ?, common_issues = ?, tips = ?
       WHERE id = ?`,
      [
        nodeData.name,
        nodeData.type || 'step',
        nodeData.description,
        toJson(nodeData.required_docs),
        nodeData.owner_dept,
        nodeData.duration_days || 0,
        toJson(nodeData.regulations),
        nodeData.sort_order || 0,
        nodeData.category || '',
        nodeData.risk_description || '',
        nodeData.detailed_description || '',
        toJson(nodeData.required_materials),
        nodeData.responsible_person || '',
        toJson(nodeData.output_documents),
        nodeData.quality_standards || '',
        toJson(nodeData.common_issues),
        nodeData.tips || '',
        nodeId
      ]
    );
    
    return { id: nodeId, ...nodeData };
  },

  // 创建关系
  async createRelationship(fromId, toId, relType = 'NEXT', conditionText = null) {
    const pool = await getPool();
    const id = `rel-${Date.now()}`;
    
    await pool.execute(
      `INSERT INTO node_relationships (id, from_node_id, to_node_id, relationship_type, condition_text)
       VALUES (?, ?, ?, ?, ?)`,
      [id, fromId, toId, relType, conditionText]
    );
    
    return { id, from_node_id: fromId, to_node_id: toId, relationship_type: relType };
  }
};

// ========== 法规检索相关（替代 ChromaDB）===========

export const regulationRepository = {
  // 搜索法规（使用 LIKE + 关键词匹配）
  async searchRegulations(query, options = {}) {
    const pool = await getPool();
    const { nResults = 5, category = null } = options;
    
    // 提取查询关键词
    const keywords = query.toLowerCase().match(/[\u4e00-\u9fa5a-z0-9]+/g) || [];
    const keywordPattern = keywords.join('|');
    
    let sql = `
      SELECT id, title, content, category, effective_date
      FROM regulations 
      WHERE status = 'active'
    `;
    
    const params = [];
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }
    
    sql += ' ORDER BY id DESC LIMIT ?';
    params.push(parseInt(nResults) || 5);
    
    const [rows] = await pool.execute(sql, params);
    
    // 计算相关性分数
    const results = rows.map(row => {
      let relevance = 0;
      const titleLower = (row.title || '').toLowerCase();
      const contentLower = (row.content || '').toLowerCase();
      
      keywords.forEach(kw => {
        if (kw.length < 2) return;
        if (titleLower.includes(kw)) relevance += 10;
        if (contentLower.includes(kw)) relevance += 1;
      });
      
      return {
        id: row.id,
        title: row.title,
        content: row.content,
        category: row.category,
        relevance: relevance / 100 // 归一化到0-1
      };
    });
    
    // 按相关性排序
    results.sort((a, b) => b.relevance - a.relevance);
    
    return { results: results.slice(0, nResults) };
  },

  // 获取所有法规
  async getAllRegulations(options = {}) {
    const pool = await getPool();
    const includeClauses = options.includeClauses === true;
    const clauseFilter = includeClauses ? '' : ' AND (is_clause IS NULL OR is_clause = FALSE)';
    const [rows] = await pool.execute(
      `SELECT * FROM regulations WHERE status = ?${clauseFilter} ORDER BY effective_date DESC`,
      ['active']
    );
    return rows;
  },

  // 添加法规
  async addRegulation(regData) {
    const pool = await getPool();
    
    await pool.execute(
      `INSERT INTO regulations (title, content, category, effective_date, status)
       VALUES (?, ?, ?, ?, ?)`,
      [
        regData.title,
        regData.content,
        regData.category || 'general',
        regData.effective_date || new Date(),
        'active'
      ]
    );
    
    const [rows] = await pool.execute('SELECT LAST_INSERT_ID() as id');
    return { id: rows[0].id, ...regData };
  },

  // 获取法规详情
  async getRegulationById(regId) {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM regulations WHERE id = ?',
      [regId]
    );
    return rows.length > 0 ? rows[0] : null;
  }
};

export default {
  getPool,
  testConnection,
  graphRepository,
  regulationRepository
};
