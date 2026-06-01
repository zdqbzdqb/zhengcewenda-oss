import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { spawn, exec } from 'child_process';
import { regulationRepository } from '../models/mysqlModel.js';
import { ragService } from '../services/ragService.js';
import { getPool } from '../models/mysqlModel.js';
import { lawQAAgent, answerQAStream } from '../services/lawQAAgent.js';

const router = Router();

// 文档内容提取函数（支持OCR）
async function extractText(filePath) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(process.cwd(), 'scripts', 'ocr_text.py');
    const tempFile = filePath + '.ocr.txt';
    
    // 用临时文件解决编码问题
    const pythonPath = process.env.PYTHON_PATH || 'python';
    const child = spawn(pythonPath, ['-X', 'utf8', scriptPath, filePath, tempFile], { shell: false });
    
    child.on('close', (code) => {
      // 读取临时文件 - 用二进制方式读取再转换
      fs.readFile(tempFile, (err, data) => {
        try { fs.unlinkSync(tempFile); } catch(e) {}
        if (err) reject(new Error('读取结果失败'));
        else {
          // 将Buffer转换为UTF-8字符串
          const content = data.toString('utf8');
          resolve(content.trim());
        }
      });
    });
  });
}

// 文件上传配置
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(process.cwd(), 'uploads', 'regulations');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${uuidv4().substring(0, 8)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({ 
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = ['.txt', '.md', '.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff', '.tif'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('仅支持 txt, md, pdf, doc, docx 格式'));
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// ========== 文档上传 ==========

// 上传政策法规文档
router.post('/documents/upload', upload.single('document'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '请选择文件' });
    }

    const { title, category } = req.body;
    const filePath = req.file.path;
    const originalName = req.file.originalname;

    // 读取文件内容
    let content = '';
    const ext = path.extname(originalName).toLowerCase();
    
    try {
      if (ext === '.txt' || ext === '.md') {
        content = fs.readFileSync(filePath, 'utf-8');
      } else if (ext === '.pdf' || ext === '.docx' || ext === '.doc') {
        // 使用Python脚本提取PDF/DOCX内容
        content = await extractText(filePath);
        if (!content || content.includes('提取失败') || content.includes('不支持')) {
          content = `[${originalName}]\n文件路径: ${filePath}\n自动提取失败，请手动复制内容`;
        }
      } else if (['.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff', '.tif'].includes(ext)) {
        // 图片格式 - 使用OCR提取文字
        content = await extractText(filePath);
        if (!content || content.includes('错误') || content.includes('失败')) {
          content = `[图片: ${originalName}]\n文件路径: ${filePath}\n自动OCR识别完成`;
        }
      } else {
        content = `[${originalName}]\n文件路径: ${filePath}\n不支持的格式`;
      }
    } catch (readError) {
      content = `[${originalName}]\n文件路径: ${filePath}\n读取失败: ${readError.message}`;
    }

    // 保存到数据库
    const regulation = await regulationRepository.addRegulation({
      title: title || originalName.replace(/\.[^/.]+$/, ''),
      content: content,
      category: category || '内部制度',
      effective_date: new Date()
    });

    // 索引到 RAG
    try {
      await ragService.indexRegulation({
        id: regulation.id,
        title: regulation.title,
        content: content,
        category: category || '内部制度'
      });
    } catch (indexError) {
      console.error('索引失败:', indexError.message);
    }

    res.json({
      success: true,
      data: {
        id: regulation.id,
        title: regulation.title,
        filename: req.file.filename,
        original_name: originalName,
        category: category || '内部制度'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 批量上传
router.post('/documents/batch-upload', upload.array('documents', 10), async (req, res) => {
  try {
    const results = [];
    const category = req.body.category || '内部制度';
    const editedContent = req.body.edited_content;  // 用户编辑过的内容
    
    for (const file of req.files) {
      const filePath = file.path;
      const originalName = file.originalname;
      
      let content = '';
      const ext = path.extname(originalName).toLowerCase();
      
      // 如果有编辑内容，直接使用
      if (editedContent) {
        content = editedContent;
      } else {
        // 没有编辑内容，正常提取
        try {
          if (ext === '.txt' || ext === '.md') {
            content = fs.readFileSync(filePath, 'utf-8');
          } else if (['.pdf', '.docx', '.doc', '.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff', '.tif'].includes(ext)) {
            content = await extractText(filePath);
            if (!content || content.includes('错误') || content.includes('失败')) {
              content = `[${originalName}]\n文件路径: ${filePath}\n自动提取失败`;
            }
          } else {
            content = `[${originalName}]\n文件路径: ${filePath}`;
          }
        } catch (e) {
          content = `[${originalName}]\n文件路径: ${filePath}\n提取失败: ${e.message}`;
        }
      }

      const regulation = await regulationRepository.addRegulation({
        title: originalName.replace(/\.[^/.]+$/, ''),
        content: content,
        category: category,
        effective_date: new Date()
      });

      try {
        await ragService.indexRegulation({
          id: regulation.id,
          title: regulation.title,
          content: content,
          category: category
        });
      } catch (e) {}

      results.push({
        id: regulation.id,
        title: regulation.title,
        original_name: originalName
      });
    }

    res.json({ success: true, data: results, message: `成功上传 ${results.length} 个文件` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 预览文档内容（不保存，仅提取文字）
router.post('/documents/preview', upload.single('document'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '请选择文件' });
    }

    const filePath = req.file.path;
    const originalName = req.file.originalname;
    const ext = path.extname(originalName).toLowerCase();

    let content = '';
    
    try {
      if (ext === '.txt' || ext === '.md') {
        content = fs.readFileSync(filePath, 'utf-8');
      } else if (['.pdf', '.docx', '.doc', '.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tiff', '.tif'].includes(ext)) {
        content = await extractText(filePath);
      } else {
        content = `[${originalName}]\n不支持的格式`;
      }
    } catch (readError) {
      content = `[${originalName}]\n读取失败: ${readError.message}`;
    }

    res.json({
      success: true,
      data: {
        filename: req.file.filename,
        original_name: originalName,
        content: content || '（未能识别出文字内容）'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取已上传文档列表
router.get('/documents', async (req, res) => {
  try {
    const regulations = await regulationRepository.getAllRegulations();
    res.json({ success: true, data: regulations });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除文档
router.delete('/documents/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    await pool.execute('DELETE FROM regulations WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 查看单篇文档内容（供"查看完整法规原文"按钮使用）
// 优先用 regulations 表的完整原文，fallback 到 knowledge_base
router.get('/documents/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const [kbRows] = await pool.execute(
      `SELECT k.id, k.question as title, k.category, k.keywords, k.procurement_type,
              k.char_count, k.source_file, k.parent_id, k.level, k.sort_order,
              k.import_session, k.created_at, k.regulation_id
       FROM knowledge_base k WHERE k.id = ?`,
      [req.params.id]
    );
    if (!kbRows.length) return res.status(404).json({ success: false, error: '文档不存在' });

    const kb = kbRows[0];

    // 如果有 regulation_id，优先从 regulations 表拿完整原文
    let content = kb.answer || '';
    if (kb.regulation_id) {
      const [regRows] = await pool.execute('SELECT content, title FROM regulations WHERE id = ?', [kb.regulation_id]);
      if (regRows.length) {
        content = regRows[0].content;
        // 同时用 regulations 表的标题（更完整）
        if (regRows[0].title && regRows[0].title !== kb.title) {
          kb.title = regRows[0].title;
        }
      }
    }

    res.json({
      success: true,
      data: { ...kb, content }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/knowledge/tree
 * 获取树状结构的知识库（按章节层级展示）
 * 兼容两种存储方式：
 * 1. parent_id 有值 → 直接用 parent_id 构建层级
 * 2. parent_id 为 NULL → 用 category 字段中的 " > " 分隔符重建层级
 */
router.get('/tree', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const [rows] = await pool.execute(
      `SELECT k.id, k.question as title, k.category, k.parent_id, k.level, k.sort_order,
              k.char_count, k.import_session, k.source_file, k.created_at,
              r.regulation_type, r.internal_level
       FROM knowledge_base k
       LEFT JOIN regulations r ON k.regulation_id = r.id
       WHERE k.import_session IS NOT NULL
       ORDER BY k.level, k.sort_order`
    );

    // 策略1：直接用 parent_id 构建（理想情况，有父子关系）
    const nodeMap = new Map();
    const roots = [];
    let hasRealParent = false;

    for (const row of rows) {
      nodeMap.set(row.id, { ...row, children: [] });
    }

    for (const node of nodeMap.values()) {
      if (node.parent_id && nodeMap.has(node.parent_id)) {
        hasRealParent = true;
        nodeMap.get(node.parent_id).children.push(node);
      } else {
        roots.push(node);
      }
    }

    // 策略2：parent_id 全为 NULL，用 category 中的 " > " 分隔符重建
    if (!hasRealParent && rows.length > 0 && rows[0].category && rows[0].category.includes(' > ')) {
      console.log('[tree] 检测到扁平结构，用 category 重建层级...');
      // 按 "一级 > 二级 > 三级" 的路径格式分组
      const pathMap = new Map(); // "一级 > 二级" -> 节点
      const itemMap = new Map(); // id -> 节点

      for (const row of rows) {
        itemMap.set(row.id, { ...row, children: [] });
      }

      for (const [id, node] of itemMap) {
        const cat = node.category || '';
        if (cat.includes(' > ')) {
          // 把 "第一章 > 第一节 > 第1条" 转成 ["第一章", "第一节", "第1条"]
          const parts = cat.split(' > ').map(p => p.trim()).filter(Boolean);
          // 为每个层级路径节点创建虚拟节点（如果不存在）
          let currentPath = '';
          let parentNode = null;
          for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            currentPath = currentPath ? currentPath + ' > ' + part : part;
            if (!pathMap.has(currentPath)) {
              const virtualNode = {
                id: 'v_' + currentPath.replace(/\s/g, '_').replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]/g, ''),
                title: part,
                category: currentPath,
                isVirtual: true,
                children: [],
                char_count: 0,
                level: i,
                sort_order: i * 1000,
                import_session: node.import_session
              };
              pathMap.set(currentPath, virtualNode);
              itemMap.set(virtualNode.id, virtualNode);
            }
            const pathNode = pathMap.get(currentPath);
            if (i < parts.length - 1) {
              // 非叶子节点：累加字数
              pathNode.char_count = (pathNode.char_count || 0) + (node.char_count || 0);
            }
            parentNode = pathNode;
          }
          // 把当前文档挂到最后一个路径节点下
          const lastPath = currentPath;
          const parentOfItem = pathMap.get(lastPath);
          if (parentOfItem) {
            parentOfItem.children.push(node);
          }
        } else {
          // 没有层级路径，当作根节点
          roots.push(node);
        }
      }

      // 重新收集所有根节点（去掉虚拟节点的"v_"前缀）
      const realRoots = [];
      for (const node of itemMap.values()) {
        if (!node.isVirtual) {
          // 已经是叶子节点了（挂在虚拟父节点下），不需要再处理
        }
        if (!node.parent_id && !node.isVirtual) {
          realRoots.push(node);
        }
      }

      // 收集顶级虚拟节点（去掉虚拟标记，转成普通节点格式给前端）
      for (const [path, node] of pathMap) {
        if (node.isVirtual && node.children.length > 0) {
          realRoots.push(node);
        }
      }

      res.json({ success: true, data: realRoots });
      return;
    }

    res.json({ success: true, data: roots });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 智能问答（使用法规问答智能体）=========

router.post('/qa/ask-enhanced', async (req, res) => {
  try {
    const { question } = req.body;
    if (!question) {
      return res.status(400).json({ success: false, error: 'Missing question' });
    }

    console.log('[QA] Question:', question);

    // 使用法规问答智能体
    const result = await lawQAAgent(question);

    return res.json({
      success: true,
      data: {
        answer: result.answer,
        sources: result.sources,
        meta: {
          engine: 'law_qa_agent',
          ...result.meta
        }
      }
    });
  } catch (error) {
    console.error('[QA] 问答失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * SSE 流式问答接口
 * POST /qa/ask-stream
 *
 * 返回 SSE 事件流：
 *   event: status   → { message: '检索中…' }
 *   event: clauses  → { count: N, clauses: [...] }
 *   event: token    → { content: '文本片段' }
 *   event: done     → { sources: [...] }
 *   event: error    → { message: '错误信息' }
 */
router.post('/qa/ask-stream', async (req, res) => {
  try {
    const { question } = req.body;
    if (!question) {
      return res.status(400).json({ success: false, error: 'Missing question' });
    }

    console.log('[QA][Stream] Question:', question);

    // 设置 SSE 头
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });

    // 消费 answerQAStream async generator
    for await (const event of answerQAStream(question)) {
      if (res.destroyed || res.writableEnded) break;

      const sseData = `data: ${JSON.stringify(event)}\n\n`;
      res.write(sseData);

      // 如果是 done 或 error 事件，结束流
      if (event.type === 'done' || event.type === 'error') {
        break;
      }
    }

    if (!res.writableEnded) {
      res.end();
    }
  } catch (error) {
    console.error('[QA][Stream] 流式问答失败:', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: error.message });
    } else if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`);
      res.end();
    }
  }
});

// ========== 批量管理 ==========

// 获取统计信息
// ========== QA history stats ==========

router.get('/qa/history/stats', async (req, res) => {
  try {
    const pool = await getPool();

    const [topQuestions] = await pool.execute(
      `SELECT question, COUNT(*) as count
       FROM qa_history
       GROUP BY question
       ORDER BY count DESC
       LIMIT 10`
    );

    const [avgTime] = await pool.execute(
      `SELECT AVG(response_time_ms) as avg_response_time,
              MIN(response_time_ms) as min_response_time,
              MAX(response_time_ms) as max_response_time
       FROM qa_history`
    );

    const [dailyCount] = await pool.execute(
      `SELECT DATE(created_at) as date, COUNT(*) as count
       FROM qa_history
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
       GROUP BY DATE(created_at)
       ORDER BY date DESC`
    );

    const [totalCount] = await pool.execute(
      `SELECT COUNT(*) as total FROM qa_history`
    );

    res.json({
      success: true,
      data: {
        topQuestions,
        avgResponseTime: avgTime[0],
        dailyCount,
        totalCount: totalCount[0].total
      }
    });
  } catch (error) {
    console.error('[QA History] stats failed:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/stats', async (req, res) => {
  try {
    const pool = await getPool();
    
    // 按法规类型和内部级别统计
    const [rows] = await pool.execute(`
      SELECT 
        regulation_type,
        internal_level,
        COUNT(*) as count
      FROM regulations 
      WHERE status = 'active'
      GROUP BY regulation_type, internal_level
    `);
    
    const stats = {
      national: 0,
      internal_1: 0,
      internal_2: 0,
      internal_3: 0,
      internal_4: 0,
      internal_other: 0,
      total: 0
    };
    
    for (const row of rows) {
      if (row.regulation_type === 'national') {
        stats.national += row.count;
      } else if (row.regulation_type === 'internal') {
        const level = row.internal_level;
        if (level === 1) stats.internal_1 += row.count;
        else if (level === 2) stats.internal_2 += row.count;
        else if (level === 3) stats.internal_3 += row.count;
        else if (level === 4) stats.internal_4 += row.count;
        else stats.internal_other += row.count;
      }
      stats.total += row.count;
    }
    
    res.json({
      success: true,
      data: stats
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 清除所有数据（需密码）
router.post('/clear-all', async (req, res) => {
  const { password } = req.body;
  const ADMIN_PASSWORD = process.env.ADMIN_CLEAR_PASSWORD || '1qaz2wsx';
  if (password !== ADMIN_PASSWORD) {
    return res.status(403).json({ success: false, error: '密码错误' });
  }
  try {
    const pool = await getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // 只清除知识库相关表
      await conn.execute('DELETE FROM knowledge_base');
      await conn.execute('DELETE FROM regulations');
      await conn.execute('DELETE FROM regulation_changelog');
      await conn.commit();
      res.json({ success: true, message: '已清除所有法规数据', stats: { tables: ['knowledge_base', 'regulations', 'regulation_changelog'] } });
    } finally {
      conn.release();
    }
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

export default router;
