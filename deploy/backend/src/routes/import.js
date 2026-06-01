﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import mammoth from 'mammoth';
import { fileURLToPath } from 'url';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { validateFileType } from '../utils/security.js';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_EXTENSIONS = ['.doc', '.docx', '.pdf', '.txt', '.md'];
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../../uploads', 'imports');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const id = uuidv4();
    cb(null, id + path.extname(file.originalname));
  }
});

const upload = multer({ storage, fileFilter: (req, file, cb) => {
  const validation = validateFileType(file, ALLOWED_EXTENSIONS);
  if (!validation.valid) return cb(new Error(validation.message), false);
  cb(null, true);
}, limits: { fileSize: MAX_FILE_SIZE } });

async function extractFileContent(filePath, ext) {
  const scriptsDir = path.join(__dirname, '../../scripts');
  
  if (ext === '.txt' || ext === '.md') {
    return fs.readFileSync(filePath, 'utf-8');
  } else if (ext === '.pdf') {
    const tmpOutput = path.join(__dirname, '../../uploads', 'imports', `ocr_${uuidv4()}.txt`);
    try {
      await execAsync(`"${process.env.PYTHON_PATH || 'python3'}" "${path.join(scriptsDir, 'ocr_text.py')}" "${filePath}" "${tmpOutput}"`);
      if (fs.existsSync(tmpOutput)) {
        const content = fs.readFileSync(tmpOutput, 'utf-8');
        fs.unlinkSync(tmpOutput);
        if (content.startsWith('[错误')) throw new Error(content);
        return content;
      }
      throw new Error('OCR未生成输出文件');
    } catch (e) {
      if (fs.existsSync(tmpOutput)) try { fs.unlinkSync(tmpOutput); } catch (_) {}
      throw e;
    }
  } else if (ext === '.doc' || ext === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }
  throw new Error('不支持的文件格式: ' + ext);
}

// 按条款拆分（精确模式）
async function splitIntoDetailedClauses(fullContent, regulationTitle, regulationId) {
  try {
    const { splitIntoClauses } = await import('../services/clauseSplitter.js');
    return splitIntoClauses(fullContent, regulationTitle, regulationId);
  } catch (e) {
    console.warn('[Import] 条款拆分器加载失败:', e.message);
    return [];
  }
}

// 简单的按章节分段
function splitByChapters(fullContent, regulationTitle) {
  const lines = fullContent.split('\n').map(l => l.trim()).filter(l => l);
  const chapters = [];
  let currentTitle = null;
  let currentLines = [];
  
  // 匹配章节标题：第一条、第二条、第一章、一、等
  const chapterPattern = /^(第[一二三四五六七八九十百千万0-9]+[章节条款项])\s*(.*)$/;
  
  for (const line of lines) {
    const match = line.match(chapterPattern);
    if (match) {
      if (currentTitle && currentLines.length > 0) {
        chapters.push({ title: currentTitle, content: currentLines.join('\n') });
      }
      // 只取"第一条"作为标题，不要后面的内容
      currentTitle = match[1];
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  
  if (currentTitle && currentLines.length > 0) {
    chapters.push({ title: currentTitle, content: currentLines.join('\n') });
  }
  
  // 如果没有检测到章节，按固定长度分段
  if (chapters.length === 0) {
    const chunkSize = 2000;
    let index = 0;
    while (index < lines.length) {
      const chunkLines = lines.slice(index, index + chunkSize / 50);
      chapters.push({
        title: `${regulationTitle} - 第${Math.floor(index / (chunkSize / 50)) + 1}部分`,
        content: chunkLines.join('\n')
      });
      index += chunkSize / 50;
    }
  }
  
  return chapters;
}

const router = Router();

// 1. 上传
router.post('/upload', authenticateToken, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: '请上传文件' });
  try {
    const ext = path.extname(req.file.originalname).toLowerCase();
    const content = await extractFileContent(req.file.path, ext);
    const taskId = path.parse(req.file.filename).name;
    
    // 修复文件名编码：multer 在 Windows 上可能将 UTF-8 错误解析为 Latin-1
    let originalName = req.file.originalname;
    try {
      const latin1 = Buffer.from(originalName, 'binary');
      const utf8 = latin1.toString('utf8');
      // 只要解码后包含中文字符就使用（不管长度）
      if (/[\u4e00-\u9fff]/.test(utf8)) {
        originalName = utf8;
      }
    } catch (_) {}
    
    // 保存文件信息到临时存储
    const taskInfo = {
      id: taskId,
      fileName: originalName,
      filePath: req.file.path,
      content: content,
      regulationType: req.body.regulation_type || 'national',
      internalLevel: req.body.internal_level ? parseInt(req.body.internal_level) : null,
      totalChars: content.length,
      title: originalName.replace(/\.[^.]+$/, '')
    };
    
    // 存入内存缓存（实际项目中应存数据库）
    global.importTasks = global.importTasks || new Map();
    global.importTasks.set(taskId, taskInfo);
    
    const chapters = splitByChapters(content, taskInfo.title);
    res.json({
      success: true,
      data: {
        taskId,
        totalChars: content.length,
        pageEstimate: Math.ceil(content.length / 1500),
        chapters: chapters.length,
        preview: content.substring(0, 3000)
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 2. 导入知识库（原文存储+向量化）
router.post('/:taskId/import', authenticateToken, async (req, res) => {
  const { taskId } = req.params;
  try {
    const task = global.importTasks?.get(taskId);
    if (!task) return res.status(404).json({ success: false, error: '任务不存在或已过期' });
    
    const { content, fileName, regulationType, internalLevel } = task;
    const regId = uuidv4();
    // 清理文件名：去掉扩展名，修复编码问题
    let title = path.parse(fileName).name;
    // 确保标题是纯UTF-8
    try {
      title = Buffer.from(title).toString('utf8');
    } catch (_) {}
    
    const { getPool } = await import('../models/mysqlModel.js');
    const pool = await getPool();
    
    // 1. 存入regulations表（完整原文）
    await pool.execute(
      'INSERT INTO regulations (id, title, content, category, status, source_file, effective_date, regulation_type, internal_level) VALUES (?, ?, ?, ?, ?, ?, CURDATE(), ?, ?)',
      [regId, title, content, '国家法规', 'active', fileName, regulationType, internalLevel]
    );
    
    // 2. 按章节分段，每段向量化后存入knowledge_base
    const chapters = splitByChapters(content, title);
    let vectorized = 0;
    
    for (let i = 0; i < chapters.length; i++) {
      const chapter = chapters[i];
      const kbId = uuidv4();
      
      // 向量化（如果有RAG服务）
      try {
        const ragService = (await import('../services/ragService.js')).default;
        if (ragService.vectorize) {
          await ragService.storeInVectorDB(chapter.content, {
            id: kbId,
            regulation_id: regId,
            regulation_title: title,
            chapter: chapter.title,
            index: i,
            regulation_type: regulationType,
            internal_level: internalLevel
          });
        }
      } catch (e) {
        console.warn('[Import] 向量化失败（可能RAG未启用）:', e.message);
      }
      
      // 存入knowledge_base（供检索用）
      await pool.execute(
        'INSERT INTO knowledge_base (id, question, answer, category, regulation_type, internal_level, keywords, procurement_type, priority_level, parent_id, level, sort_order, import_session, char_count, regulation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, NULL, 1, ?, ?, ?, ?, NOW())',
        [kbId, chapter.title, chapter.content, '国家法规', regulationType, internalLevel, '[]', 'all', i, 'import-' + regId, chapter.content.length, regId]
      );
      vectorized++;
    }
    
    // 3. 按条款拆分，每条独立存入regulations和knowledge_base（供BM25检索）
    let clauseCount = 0;
    try {
      const clauses = await splitIntoDetailedClauses(content, title, regId);
      for (const clause of clauses) {
        const clauseId = uuidv4();
        // 存入regulations表（标记为条款）
        await pool.execute(
          'INSERT INTO regulations (id, title, content, category, status, regulation_type, internal_level, is_clause, clause_number, chapter, parent_regulation_id) VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?)',
          [clauseId, `${title} 第${clause.clauseNumber}条`, clause.fullText, '国家法规', 'active', regulationType, internalLevel, clause.clauseNumber, clause.chapter || '', regId]
        );
        // 存入knowledge_base（供前端检索）
        await pool.execute(
          'INSERT INTO knowledge_base (id, question, answer, category, regulation_type, internal_level, priority_level, regulation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, 5, ?, NOW())',
          [clauseId, `${title} 第${clause.clauseNumber}条`, clause.fullText, '国家法规', regulationType, internalLevel, regId]
        );
        clauseCount++;
      }
      console.log(`[Import] 已拆分 ${clauseCount} 条条款`);
    } catch (e) {
      console.warn('[Import] 条款拆分失败（不影响主流程）:', e.message);
    }
    
    // 清理临时数据
    global.importTasks.delete(taskId);
    if (fs.existsSync(task.filePath)) fs.unlinkSync(task.filePath);
    
    res.json({
      success: true,
      data: {
        regulationId: regId,
        title: title,
        totalChars: content.length,
        chapters: chapters.length,
        vectorized: vectorized,
        clauses: clauseCount
      }
    });
  } catch (e) {
    console.error('[Import] 导入失败:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

// 获取任务状态
router.get('/tasks', authenticateToken, (req, res) => {
  const tasks = [];
  for (const [id, task] of (global.importTasks || new Map())) {
    tasks.push({ id, fileName: task.fileName, totalChars: task.totalChars });
  }
  res.json({ success: true, data: tasks });
});

export default router;
