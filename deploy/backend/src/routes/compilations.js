/**
 * 汇编录入路由
 */
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { compilationRepository } from '../services/compilationService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { sanitizeFilePath, generateSafeFilename } from '../utils/security.js';

const router = Router();

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.doc', '.txt', '.md'];

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(process.cwd(), 'uploads', 'compilations');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const safeName = generateSafeFilename(file.originalname);
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXTENSIONS.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('仅支持 pdf/docx/doc/txt/md 格式'));
    }
  }
});

router.get('/', asyncHandler(async (req, res) => {
  const rows = await compilationRepository.getAll();
  res.json({ success: true, data: rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ success: false, error: '名称不能为空' });
  const item = await compilationRepository.create({ name, description });
  res.json({ success: true, data: item });
}));

router.get('/procurement-matrix', asyncHandler(async (req, res) => {
  const { getPool } = await import('../models/mysqlModel.js');
  const pool = await getPool();
  const [types] = await pool.execute('SELECT id, name, icon, scope FROM procurement_types ORDER BY sort_order');
  const [methods] = await pool.execute('SELECT id, name, code, description FROM procurement_methods ORDER BY sort_order');
  res.json({ success: true, data: { types, methods } });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const item = await compilationRepository.getById(req.params.id);
  if (!item) return res.status(404).json({ success: false, error: '不存在' });
  res.json({ success: true, data: item });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const { name, description, status } = req.body;
  const item = await compilationRepository.update(req.params.id, { name, description, status });
  res.json({ success: true, data: item });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await compilationRepository.delete(req.params.id);
  res.json({ success: true });
}));

router.get('/:id/tree', asyncHandler(async (req, res) => {
  const tree = await compilationRepository.getTree(req.params.id);
  res.json({ success: true, data: tree });
}));

router.post('/:id/nodes', asyncHandler(async (req, res) => {
  const { title, parent_id, node_type, sort_order } = req.body;
  if (!title) return res.status(400).json({ success: false, error: '标题不能为空' });
  const node = await compilationRepository.createNode({
    compilation_id: req.params.id,
    parent_id,
    title,
    node_type: node_type || 'folder',
    sort_order: sort_order || 0
  });
  res.json({ success: true, data: node });
}));

router.put('/:id/nodes/:nodeId', asyncHandler(async (req, res) => {
  const { title, parent_id, node_type, sort_order } = req.body;
  const node = await compilationRepository.updateNode(req.params.nodeId, {
    title, parent_id, node_type, sort_order
  });
  res.json({ success: true, data: node });
}));

router.delete('/:id/nodes/:nodeId', asyncHandler(async (req, res) => {
  await compilationRepository.deleteNode(req.params.nodeId);
  res.json({ success: true });
}));

router.post('/:id/nodes/:nodeId/upload', upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: '请选择文件' });
  }
  const nodeId = req.params.nodeId;
  if (!nodeId) {
    return res.status(400).json({ success: false, error: '节点ID不能为空' });
  }
  
  const uploadDir = path.join(process.cwd(), 'uploads', 'compilations');
  const safePath = sanitizeFilePath(req.file.filename, uploadDir);
  
  const node = await compilationRepository.attachFile(nodeId, { ...req.file, path: safePath });
  
  const safeNode = {
    id: node?.id, compilation_id: node?.compilation_id, parent_id: node?.parent_id,
    title: node?.title, node_type: node?.node_type, sort_order: node?.sort_order,
    file_original_name: node?.file_original_name, file_size: node?.file_size,
    char_count: node?.char_count, created_at: node?.created_at
  };
  res.json({ success: true, data: safeNode, autoChildren: node?.autoChildren || [] });
}));

router.get('/:id/nodes/:nodeId/pdf', asyncHandler(async (req, res) => {
  const node = await compilationRepository.getNodeById(req.params.nodeId);
  if (!node) return res.status(404).json({ success: false, error: '节点不存在' });
  if (!node.file_path) return res.status(404).json({ success: false, error: '该节点无文件' });
  const relative = node.file_path.split('uploads\\').pop() || node.file_path.split('uploads/').pop();
  res.json({ success: true, data: { url: `/uploads/${relative}`, originalName: node.file_original_name } });
}));

router.post('/:id/generate-kb', asyncHandler(async (req, res) => {
  const result = await compilationRepository.generateKnowledgeBase(req.params.id);
  res.json({ success: true, data: result });
}));

router.get('/:compilationId/knowledge-entries', asyncHandler(async (req, res) => {
  const { getPool } = await import('../models/mysqlModel.js');
  const pool = await getPool();
  const [rows] = await pool.execute(
    `SELECT kb.id, kb.title, kb.category, kb.keywords, kb.char_count, kb.created_at,
            cn.title AS node_title, cn.id AS node_id
     FROM knowledge_base kb
     JOIN compilation_nodes cn ON kb.node_id = cn.id
     WHERE cn.compilation_id = ?
     ORDER BY cn.sort_order, kb.created_at`,
    [req.params.compilationId]
  );
  res.json({ success: true, data: rows });
}));

export default router;
