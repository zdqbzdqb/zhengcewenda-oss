import { getPool } from './mysqlModel.js';

// 采购类型 Repository
// 表结构: id, name, name_en, icon, description, scope, threshold,
//          legal_basis, features, avg_duration, required_docs,
//          process_category, sort_order, status, created_at, updated_at
export const procurementTypeRepository = {
  async getAll() {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM procurement_types WHERE status = "active" ORDER BY sort_order, name'
    );
    return rows;
  },

  async getById(id) {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM procurement_types WHERE id = ?', [id]
    );
    return rows[0] || null;
  },

  async create(data) {
    const pool = await getPool();
    const id = data.id || `type-${Date.now()}`;
    await pool.execute(
      `INSERT INTO procurement_types (id, name, name_en, icon, description, scope, threshold, process_category, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, data.name, data.name_en || '', data.icon || '', data.description || '',
       data.scope || '', data.threshold || '', data.process_category || '', data.sort_order || 0]
    );
    return { id, ...data };
  },

  async update(id, data) {
    const pool = await getPool();
    await pool.execute(
      `UPDATE procurement_types SET name=?, name_en=?, icon=?, description=?, scope=?,
       threshold=?, process_category=?, sort_order=? WHERE id=?`,
      [data.name, data.name_en || '', data.icon || '', data.description || '',
       data.scope || '', data.threshold || '', data.process_category || '',
       data.sort_order || 0, id]
    );
    return { id, ...data };
  },

  async delete(id) {
    const pool = await getPool();
    await pool.execute('UPDATE procurement_types SET status="inactive" WHERE id = ?', [id]);
  }
};

// 采购方式 Repository
// 表结构: id, name, code, description, applicable_types, sort_order, created_at, updated_at
export const procurementMethodRepository = {
  async getAll() {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM procurement_methods ORDER BY sort_order, name'
    );
    return rows.map(row => ({
      ...row,
      applicable_types: typeof row.applicable_types === 'string'
        ? JSON.parse(row.applicable_types) : (row.applicable_types || []),
      // 解析 amount_threshold，同时映射为 amount_range 供前端兼容
      amount_threshold: typeof row.amount_threshold === 'string'
        ? JSON.parse(row.amount_threshold) : (row.amount_threshold || {}),
      amount_range: typeof row.amount_threshold === 'string'
        ? JSON.parse(row.amount_threshold) : (row.amount_threshold || {})
    }));
  },

  async getById(id) {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM procurement_methods WHERE id = ?', [id]
    );
    if (!rows[0]) return null;
    return {
      ...rows[0],
      applicable_types: typeof rows[0].applicable_types === 'string'
        ? JSON.parse(rows[0].applicable_types) : (rows[0].applicable_types || []),
      amount_threshold: typeof rows[0].amount_threshold === 'string'
        ? JSON.parse(rows[0].amount_threshold) : (rows[0].amount_threshold || {}),
      amount_range: typeof rows[0].amount_threshold === 'string'
        ? JSON.parse(rows[0].amount_threshold) : (rows[0].amount_threshold || {})
    };
  },

  async create(data) {
    const pool = await getPool();
    const id = data.id || `method-${Date.now()}`;
    await pool.execute(
      `INSERT INTO procurement_methods (id, name, code, description, applicable_types, amount_threshold, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, data.name, data.code, data.description || '',
       JSON.stringify(data.applicable_types || []),
       JSON.stringify(data.amount_threshold || {}),
       data.sort_order || 0]
    );
    return { id, ...data };
  },

  async update(id, data) {
    const pool = await getPool();
    await pool.execute(
      `UPDATE procurement_methods SET name=?, code=?, description=?, applicable_types=?, amount_threshold=?, sort_order=? WHERE id=?`,
      [data.name, data.code, data.description || '',
       JSON.stringify(data.applicable_types || []),
       JSON.stringify(data.amount_threshold || {}),
       data.sort_order || 0, id]
    );
    return { id, ...data };
  },

  async delete(id) {
    const pool = await getPool();
    await pool.execute('DELETE FROM procurement_methods WHERE id = ?', [id]);
  }
};

// 法规变更记录 Repository
export const changelogRepository = {
  async getPending() {
    const pool = await getPool();
    const [rows] = await pool.execute(
      `SELECT * FROM regulation_changelog WHERE status = 'pending' ORDER BY created_at DESC`
    );
    return this.parseRows(rows);
  },

  async getAll(options = {}) {
    const pool = await getPool();
    const { status, limit = 50 } = options;
    let sql = 'SELECT * FROM regulation_changelog';
    const params = [];
    if (status) {
      sql += ' WHERE status = ?';
      params.push(status);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(parseInt(limit));
    const [rows] = await pool.execute(sql, params);
    return this.parseRows(rows);
  },

  async create(data) {
    const pool = await getPool();
    const id = data.id || `chg-${Date.now()}`;
    await pool.execute(
      `INSERT INTO regulation_changelog
       (id, regulation_id, document_id, change_type, title, content_summary,
        old_version, new_version, detected_types, detected_methods, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [id, data.regulation_id || null, data.document_id || null, data.change_type,
       data.title, data.content_summary || '', data.old_version || '', data.new_version || '',
       JSON.stringify(data.detected_types || []),
       JSON.stringify(data.detected_methods || [])]
    );
    return { id, ...data };
  },

  async approve(id, reviewNotes = '') {
    const pool = await getPool();
    await pool.execute(
      `UPDATE regulation_changelog SET status='approved', reviewed_at=NOW(), review_notes=? WHERE id=?`,
      [reviewNotes, id]
    );
  },

  async reject(id, reviewNotes = '') {
    const pool = await getPool();
    await pool.execute(
      `UPDATE regulation_changelog SET status='rejected', reviewed_at=NOW(), review_notes=? WHERE id=?`,
      [reviewNotes, id]
    );
  },

  async merge(id) {
    const pool = await getPool();
    await pool.execute(
      `UPDATE regulation_changelog SET status='merged', reviewed_at=NOW() WHERE id=?`,
      [id]
    );
  },

  parseRows(rows) {
    return rows.map(row => ({
      ...row,
      detected_types: typeof row.detected_types === 'string'
        ? JSON.parse(row.detected_types) : (row.detected_types || []),
      detected_methods: typeof row.detected_methods === 'string'
        ? JSON.parse(row.detected_methods) : (row.detected_methods || [])
    }));
  }
};
