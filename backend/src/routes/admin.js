import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { graphRepository, regulationRepository, getPool } from '../models/mysqlModel.js';
import { authenticateToken } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

// ========== 节点管理 ==========

// 创建节点
router.post('/nodes', async (req, res) => {
  try {
    const nodeData = {
      id: `node-${uuidv4().substring(0, 8)}`,
      name: req.body.name,
      type: req.body.type || 'step',
      description: req.body.description,
      required_docs: req.body.required_docs || [],
      owner_dept: req.body.owner_dept,
      duration_days: req.body.duration_days || 1,
      regulations: req.body.regulations || [],
      sort_order: req.body.sort_order || 0
    };
    
    const node = await graphRepository.createNode(nodeData);
    res.json({ success: true, data: node });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新节点
router.put('/nodes/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute(
      `UPDATE process_nodes SET 
        name = ?, type = ?, description = ?, required_docs = ?, 
        owner_dept = ?, duration_days = ?, regulations = ?, sort_order = ?
       WHERE id = ?`,
      [
        req.body.name,
        req.body.type,
        req.body.description,
        JSON.stringify(req.body.required_docs || []),
        req.body.owner_dept,
        req.body.duration_days,
        JSON.stringify(req.body.regulations || []),
        req.body.sort_order,
        id
      ]
    );
    
    res.json({ success: true, message: '节点更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除节点
router.delete('/nodes/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute('DELETE FROM process_nodes WHERE id = ?', [id]);
    res.json({ success: true, message: '节点删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 关系管理 ==========

// 创建关系
router.post('/relationships', async (req, res) => {
  try {
    const { from_node_id, to_node_id, relationship_type, condition_text } = req.body;
    const rel = await graphRepository.createRelationship(from_node_id, to_node_id, relationship_type || 'NEXT', condition_text);
    res.json({ success: true, data: rel });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除关系
router.delete('/relationships/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute('DELETE FROM node_relationships WHERE id = ?', [id]);
    res.json({ success: true, message: '关系删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 法规管理 ==========

// 创建法规
router.post('/regulations', async (req, res) => {
  try {
    const regData = {
      id: `reg-${uuidv4().substring(0, 8)}`,
      title: req.body.title,
      content: req.body.content,
      category: req.body.category || 'general',
      effective_date: req.body.effective_date || new Date()
    };
    
    const result = await regulationRepository.addRegulation(regData);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新法规
router.put('/regulations/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute(
      `UPDATE regulations SET title = ?, content = ?, category = ?, effective_date = ?, status = ? WHERE id = ?`,
      [
        req.body.title,
        req.body.content,
        req.body.category,
        req.body.effective_date,
        req.body.status,
        id
      ]
    );
    
    res.json({ success: true, message: '法规更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取单条法规详情
router.get('/regulations/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM regulations WHERE id = ?',
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: '法规不存在' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取所有法规
router.get('/regulations', async (req, res) => {
  try {
    const regs = await regulationRepository.getAllRegulations();
    res.json({ success: true, data: regs });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除法规
router.delete('/regulations/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute('DELETE FROM regulations WHERE id = ?', [id]);
    res.json({ success: true, message: '法规删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 系统配置 ==========

// 获取配置
router.get('/config', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const [rows] = await pool.execute('SELECT * FROM system_config');
    
    const config = {};
    for (const row of rows) {
      config[row.key] = row.value;
    }
    
    res.json({ success: true, data: config });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新配置
router.put('/config', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { key, value } = req.body;
    
    await pool.execute(
      'UPDATE system_config SET value = ? WHERE `key` = ?',
      [value, key]
    );
    
    res.json({ success: true, message: '配置更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 审计日志管理 ==========

// 查询审计日志
router.get('/audit-logs', authenticateToken, asyncHandler(async (req, res) => {
  // 只有管理员可以查看审计日志
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }

  const {
    page = 1,
    pageSize = 50,
    action,
    username,
    startDate,
    endDate,
    targetType
  } = req.query;

  const offset = (parseInt(page) - 1) * parseInt(pageSize);
  const pool = await getPool();

  // 构建查询条件
  const conditions = [];
  const params = [];

  if (action) {
    conditions.push('action = ?');
    params.push(action);
  }

  if (username) {
    conditions.push('username LIKE ?');
    params.push(`%${username}%`);
  }

  if (targetType) {
    conditions.push('target_type = ?');
    params.push(targetType);
  }

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(endDate + ' 23:59:59'); // 包含当天结束时间
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 查询总数
  const [countResult] = await pool.execute(
    `SELECT COUNT(*) as total FROM audit_logs ${whereClause}`,
    params
  );

  // 查询数据
  const [rows] = await pool.execute(
    `SELECT
      id, user_id, username, action, target_type, target_id,
      ip_address, user_agent, created_at
     FROM audit_logs
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize), offset]
  );

  res.json({
    success: true,
    data: {
      list: rows,
      total: countResult[0].total,
      page: parseInt(page),
      pageSize: parseInt(pageSize)
    }
  });
}));

// 获取单条审计日志详情（包含完整的details字段）
router.get('/audit-logs/:id', authenticateToken, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }

  const pool = await getPool();
  const [rows] = await pool.execute(
    'SELECT * FROM audit_logs WHERE id = ?',
    [req.params.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ success: false, error: '日志不存在' });
  }

  // 解析JSON字段
  const log = rows[0];
  if (log.details && typeof log.details === 'string') {
    try {
      log.details = JSON.parse(log.details);
    } catch (e) {
      console.error('[Admin] 解析details失败:', e);
    }
  }

  res.json({
    success: true,
    data: log
  });
}));

// 导出审计日志为CSV
router.get('/audit-logs/export/csv', authenticateToken, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }

  const { startDate, endDate, action, username } = req.query;

  if (!startDate || !endDate) {
    return res.status(400).json({ success: false, error: '请指定开始和结束日期' });
  }

  const pool = await getPool();

  // 构建查询条件
  const conditions = ['created_at >= ?', 'created_at <= ?'];
  const params = [startDate, endDate + ' 23:59:59'];

  if (action) {
    conditions.push('action = ?');
    params.push(action);
  }

  if (username) {
    conditions.push('username LIKE ?');
    params.push(`%${username}%`);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  // 查询数据
  const [rows] = await pool.execute(
    `SELECT
      id, username, action, target_type, target_id,
      ip_address, created_at
     FROM audit_logs
     ${whereClause}
     ORDER BY created_at DESC`,
    params
  );

  // 生成CSV内容
  const csvHeader = ['ID', '用户名', '操作类型', '目标类型', '目标ID', 'IP地址', '操作时间'].join(',');
  const csvRows = rows.map(row => [
    row.id,
    row.username || '',
    row.action,
    row.target_type || '',
    row.target_id || '',
    row.ip_address || '',
    row.created_at
  ].map(field => `"${String(field).replace(/"/g, '""')}"`).join(','));

  const csv = [csvHeader, ...csvRows].join('\n');

  // 设置响应头
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename=audit_logs_${startDate}_${endDate}.csv`);

  // 添加BOM以支持Excel正确显示中文
  res.send('﻿' + csv);
}));

// 获取审计日志统计信息
router.get('/audit-logs/stats/summary', authenticateToken, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }

  const { days = 7 } = req.query;
  const pool = await getPool();

  // 按操作类型统计
  const [actionStats] = await pool.execute(
    `SELECT action, COUNT(*) as count
     FROM audit_logs
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     GROUP BY action
     ORDER BY count DESC`,
    [parseInt(days)]
  );

  // 按用户统计
  const [userStats] = await pool.execute(
    `SELECT username, COUNT(*) as count
     FROM audit_logs
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) AND username IS NOT NULL
     GROUP BY username
     ORDER BY count DESC
     LIMIT 10`,
    [parseInt(days)]
  );

  // 按日期统计
  const [dateStats] = await pool.execute(
    `SELECT DATE(created_at) as date, COUNT(*) as count
     FROM audit_logs
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     GROUP BY DATE(created_at)
     ORDER BY date DESC`,
    [parseInt(days)]
  );

  // 总数
  const [totalResult] = await pool.execute(
    'SELECT COUNT(*) as total FROM audit_logs'
  );

  res.json({
    success: true,
    data: {
      total: totalResult[0].total,
      actionStats,
      userStats,
      dateStats
    }
  });
}));

export default router;
