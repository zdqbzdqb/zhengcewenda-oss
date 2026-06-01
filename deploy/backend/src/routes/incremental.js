/**
 * 增量法规 API 路由
 * 上传零星新增法规 → LLM 提取关键信息 → 生成变更记录
 */
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { incrementalRegulationService } from '../services/incrementalRegulationService.js';
import { changelogRepository } from '../models/procurementModel.js';

const router = Router();

// 配置文件上传
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.cwd(), 'backend', 'uploads', 'incremental');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${Math.random().toString(36).substring(2)}-${file.originalname}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.docx', '.doc', '.txt', '.md', '.pdf'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('仅支持 .docx .doc .txt .md .pdf'));
    }
  }
});

/**
 * POST /api/incremental/upload
 * 上传增量法规，返回 LLM 提取结果 + 变更记录
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '请上传文件' });
    }

    const file = req.file;
    let title = req.body.title || file.originalname.replace(/\.[^.]+$/, '');

    const ext = path.extname(file.originalname).toLowerCase();

    // LLM 处理：提取关键信息 + 生成变更记录（mammoth→OCR 链在 service 层处理）
    const result = await incrementalRegulationService.processIncrementalRegulation(
      title, file.path, ext, null
    );

    // 清理上传文件
    try { fs.unlinkSync(file.path); } catch(e) {}

    res.json({
      success: true,
      data: {
        changeId: result.change.id,
        title,
        summary: result.extracted.summary,
        applicableTypes: result.extracted.applicable_types,
        applicableMethods: result.extracted.applicable_methods,
        nodeSuggestions: result.extracted.node_suggestions,
        knowledgeEntries: result.extracted.knowledge_entries,
        keyProvisions: result.extracted.key_provisions,
        llmSuccess: result.extracted.llm_success
      }
    });

  } catch (e) {
    console.error('[Incremental] 上传处理失败:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * POST /api/incremental/apply
 * 确认变更：写入知识库
 */
router.post('/apply', async (req, res) => {
  try {
    const { changeId, approvedNodeSuggestions } = req.body;
    if (!changeId) {
      return res.status(400).json({ success: false, error: '缺少 changeId' });
    }

    const result = await incrementalRegulationService.applyChange(
      changeId, approvedNodeSuggestions || []
    );

    res.json({ success: true, ...result });
  } catch (e) {
    console.error('[Incremental] 确认变更失败:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * GET /api/incremental/changes
 * 获取所有变更记录
 */
router.get('/changes', async (req, res) => {
  try {
    const { status } = req.query;
    const changes = await changelogRepository.getAll({ status, limit: 50 });
    res.json({ success: true, data: changes });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

export default router;
