import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import graphService from '../services/graphService.js';
import { getPool } from '../models/mysqlModel.js';
import { procurementMethodRepository } from '../models/procurementModel.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = Router();

const PROCESS_NODE_DETAIL_FIELDS = [
  'name', 'type', 'description', 'required_docs', 'owner_dept',
  'duration_days', 'regulations', 'sort_order', 'category',
  'risk_description', 'detailed_description', 'required_materials',
  'responsible_person', 'output_documents', 'quality_standards',
  'common_issues', 'tips'
];

export function buildProcessNodeUpdatePayload(existing, body) {
  const payload = {};

  for (const field of PROCESS_NODE_DETAIL_FIELDS) {
    payload[field] = body[field] !== undefined ? body[field] : existing[field];
  }

  if (existing.applicable_types !== undefined) {
    payload.applicable_types = existing.applicable_types;
  }

  return payload;
}

// 获取所有节点（支持按采购类型过滤）
router.get('/nodes', asyncHandler(async (req, res) => {
  const { type, method } = req.query;
  const pool = await getPool();
  
  const conditions = ['1=1'];
  const params = [];

  if (method) {
    conditions.push('(category = ? OR category IS NULL)');
    params.push(method);
  }

  if (type) {
    conditions.push('(applicable_types LIKE ? OR applicable_types = ? OR applicable_types IS NULL)');
    params.push(`%${type}%`, '["all"]');
  }
  
  const sql = `SELECT * FROM process_nodes WHERE ${conditions.join(' AND ')} ORDER BY sort_order, name`;
  const [rows] = await pool.execute(sql, params);
  res.json({ success: true, data: rows });
}));

// 获取完整流程图
router.get('/', asyncHandler(async (req, res) => {
  const { type } = req.query;
  const flows = await graphService.getProcessFlow(type);
  res.json({ success: true, data: flows });
}));

// 获取单个节点详情（公开接口，所有用户可访问）
router.get('/:id', asyncHandler(async (req, res) => {
  const node = await graphService.getNodeById(req.params.id);
  if (!node) {
    return res.status(404).json({ success: false, error: '节点不存在' });
  }
  res.json({ success: true, data: node });
}));

// 创建流程节点（管理员）
router.post('/', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const nodeData = {
    id: req.body.id || uuidv4(),
    name: req.body.name,
    type: req.body.type || 'step',
    description: req.body.description,
    required_docs: req.body.required_docs || [],
    owner_dept: req.body.owner_dept,
    duration_days: req.body.duration_days,
    regulations: req.body.regulations || [],
    sort_order: req.body.sort_order || 0,
    category: req.body.category || '',
    risk_description: req.body.risk_description || '',
    detailed_description: req.body.detailed_description || '',
    required_materials: req.body.required_materials || [],
    responsible_person: req.body.responsible_person || '',
    output_documents: req.body.output_documents || [],
    quality_standards: req.body.quality_standards || '',
    common_issues: req.body.common_issues || [],
    tips: req.body.tips || ''
  };
  
  const node = await graphService.createNode(nodeData);
  res.json({ success: true, data: node });
}));

// 更新流程节点（管理员）
router.put('/:id', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const pool = await getPool();
  const [rows] = await pool.execute('SELECT * FROM process_nodes WHERE id = ?', [req.params.id]);
  
  if (rows.length === 0) {
    return res.status(404).json({ success: false, error: '节点不存在' });
  }
  
  const existing = rows[0];
  
  const nodeData = {
    name: req.body.name !== undefined ? req.body.name : existing.name,
    type: req.body.type !== undefined ? req.body.type : existing.type,
    description: req.body.description !== undefined ? req.body.description : existing.description,
    required_docs: req.body.required_docs !== undefined ? req.body.required_docs : existing.required_docs,
    owner_dept: req.body.owner_dept !== undefined ? req.body.owner_dept : existing.owner_dept,
    duration_days: req.body.duration_days !== undefined ? req.body.duration_days : existing.duration_days,
    regulations: req.body.regulations !== undefined ? req.body.regulations : existing.regulations,
    sort_order: req.body.sort_order !== undefined ? req.body.sort_order : existing.sort_order,
    category: req.body.category !== undefined ? req.body.category : existing.category,
    risk_description: req.body.risk_description !== undefined ? req.body.risk_description : existing.risk_description,
    detailed_description: req.body.detailed_description !== undefined ? req.body.detailed_description : existing.detailed_description,
    required_materials: req.body.required_materials !== undefined ? req.body.required_materials : existing.required_materials,
    responsible_person: req.body.responsible_person !== undefined ? req.body.responsible_person : existing.responsible_person,
    output_documents: req.body.output_documents !== undefined ? req.body.output_documents : existing.output_documents,
    quality_standards: req.body.quality_standards !== undefined ? req.body.quality_standards : existing.quality_standards,
    common_issues: req.body.common_issues !== undefined ? req.body.common_issues : existing.common_issues,
    tips: req.body.tips !== undefined ? req.body.tips : existing.tips
  };
  
  const node = await graphService.updateNode(req.params.id, nodeData);
  res.json({ success: true, data: node });
}));

// 管理员专用：编辑节点详情（支持所有详情字段）
router.put('/:id/details', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updates = {};

  for (const field of PROCESS_NODE_DETAIL_FIELDS) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }
  
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ success: false, error: '没有提供要更新的字段' });
  }

  const pool = await getPool();
  const [rows] = await pool.execute('SELECT * FROM process_nodes WHERE id = ?', [id]);

  if (rows.length === 0) {
    return res.status(404).json({ success: false, error: '节点不存在' });
  }

  const nodeData = buildProcessNodeUpdatePayload(rows[0], updates);
  const node = await graphService.updateNode(id, nodeData);
  res.json({ success: true, data: node });
}));

// 创建节点关联（管理员）
router.post('/:fromId/next/:toId', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { fromId, toId } = req.params;
  const relType = req.body.type || 'NEXT';
  
  const rel = await graphService.createRelationship(fromId, toId, relType);
  res.json({ success: true, data: rel });
}));

// 获取节点关联的法规
router.get('/:id/regulations', asyncHandler(async (req, res) => {
  const regs = await graphService.getNodeRegulations(req.params.id);
  res.json({ success: true, data: regs });
}));

// 删除流程节点（管理员）
router.delete('/:id', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const pool = await getPool();
  
  await pool.execute('DELETE FROM node_relationships WHERE from_node_id = ? OR to_node_id = ?', [req.params.id, req.params.id]);
  
  const [result] = await pool.execute('DELETE FROM process_nodes WHERE id = ?', [req.params.id]);
  
  if (result.affectedRows === 0) {
    return res.status(404).json({ success: false, error: '节点不存在' });
  }
  
  res.json({ success: true, message: '节点删除成功' });
}));

// 清除所有流程节点（管理员）
router.post('/clear-all', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { password } = req.body;
  const ADMIN_PASSWORD = process.env.ADMIN_CLEAR_PASSWORD || '1qaz2wsx';
  if (password !== ADMIN_PASSWORD) {
    return res.status(403).json({ success: false, error: '密码错误' });
  }
  
  const pool = await getPool();
  await pool.execute('DELETE FROM process_nodes');
  await pool.execute('DELETE FROM node_relationships');
  
  res.json({ success: true, message: '已清除所有流程节点' });
}));

export default router;
