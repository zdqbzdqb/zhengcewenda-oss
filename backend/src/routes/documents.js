import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { initChroma, addDocuments } from '../models/chromadbModel.js';

const router = Router();
const __dirname = path.dirname('.');

// 确保上传目录存在
const uploadDir = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// 配置 multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 50 * 1024 * 1024 // 50MB
  }
});

// 文档列表
router.get('/', async (req, res) => {
  try {
    // 简化的文档列表，实际应该从数据库读取
    const files = fs.readdirSync(uploadDir)
      .filter(f => f.endsWith('.pdf') || f.endsWith('.docx'))
      .map(f => ({
        filename: f,
        path: `${uploadDir}/${f}`,
        uploaded_at: fs.statSync(`${uploadDir}/${f}`).mtime
      }));
    
    res.json({ success: true, data: files });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 上传文档
router.post('/upload', upload.single('document'), async (req, res) => {
  try {
    try {
      if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch (cleanupError) {
      console.warn('[Documents] 旧上传入口临时文件清理失败:', cleanupError.message);
    }
    return res.status(410).json({
      success: false,
      error: '该旧文档上传入口已停用。请使用管理员后台“法规导入”，确保生成条款级知识库、政策标签和检索索引。'
    });

    if (!req.file) {
      return res.status(400).json({ success: false, error: '未上传文件' });
    }
    
    const filePath = req.file.path;
    const title = req.body.title || req.file.originalname;
    const category = req.body.category || 'general';
    
    // 解析文档内容
    const content = await parseDocument(filePath);
    
    // 生成向量并存储
    const docId = uuidv4();
    await initChroma('regulations');
    
    await ragService.indexRegulation({
      id: docId,
      title,
      content,
      category
    });
    
    res.json({
      success: true,
      data: {
        id: docId,
        filename: req.file.filename,
        title,
        category,
        uploaded_at: new Date().toISOString()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 解析文档
async function parseDocument(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  
  if (ext === '.pdf') {
    const data = await pdfParse(filePath);
    return data.text;
  } else if (ext === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  } else {
    throw new Error(`不支持的文件格式: ${ext}`);
  }
}

export default router;
