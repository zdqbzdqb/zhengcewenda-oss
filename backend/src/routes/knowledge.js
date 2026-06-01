import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn, exec } from 'child_process';
import { regulationRepository } from '../models/mysqlModel.js';
import { ragService } from '../services/ragService.js';
import { getPool } from '../models/mysqlModel.js';
import { lawQAAgent, answerQAStream } from '../services/lawQAAgent.js';
import { ensurePolicyWikiTables } from '../services/policyWikiRepository.js';
import { ensureKnowledgeChunkTables } from '../services/knowledgeChunkRepository.js';
import {
  ensureKnowledgeEmbeddingTables,
  rebuildKnowledgeEmbeddings
} from '../services/embeddingRepository.js';
import {
  ensurePolicyGraphTables,
  rebuildPolicyGraph
} from '../services/policyGraphRepository.js';
import { enrichWithKnowledgeChunks } from '../services/hybridPolicyRetriever.js';
import { rebuildKnowledgeRetrievalIndexes, getKnowledgeMaintenanceStatus } from '../services/knowledgeMaintenanceService.js';
import { auditKnowledgeBuild } from '../services/knowledgeBuildAuditService.js';
import { clearKnowledgeTables } from '../services/knowledgeClearService.js';
import { auditMiddleware, AUDIT_ACTIONS } from '../middleware/audit.js';
import { authenticateToken } from '../middleware/auth.js';

const router = Router();

async function optionalAuthenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return next();
  return authenticateToken(req, res, next);
}

// ES Module 兼容 __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 加载预设常见问题
let commonQuestions = [];
try {
  const commonQuestionsPath = path.join(process.cwd(), 'data', 'common-questions.json');
  const data = fs.readFileSync(commonQuestionsPath, 'utf-8');
  commonQuestions = JSON.parse(data);
} catch (error) {
  console.warn('[Knowledge] 加载常见问题失败:', error.message);
  commonQuestions = [];
}

// 文档内容提取函数（支持OCR）
async function extractText(filePath) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(process.cwd(), 'scripts', 'ocr_text.py');
    const tempFile = filePath + '.ocr.txt';
    
    // 用临时文件解决编码问题
    const child = spawn('C:/Python314/python.exe', ['-X', 'utf8', scriptPath, filePath, tempFile], { shell: false });
    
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
    try {
      if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch (cleanupError) {
      console.warn('[Knowledge] 旧上传入口临时文件清理失败:', cleanupError.message);
    }
    return res.status(410).json({
      success: false,
      error: '该旧上传入口已停用。请在管理员后台使用“法规导入”，以生成条款级知识库、政策标签和BM25检索索引。'
    });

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
    for (const file of req.files || []) {
      try {
        if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch (cleanupError) {
        console.warn('[Knowledge] 旧批量上传入口临时文件清理失败:', cleanupError.message);
      }
    }
    return res.status(410).json({
      success: false,
      error: '该旧批量上传入口已停用。请在管理员后台使用“法规导入/批量导入”，以生成条款级知识库、政策标签和BM25检索索引。'
    });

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
router.delete('/documents/:id', auditMiddleware(AUDIT_ACTIONS.DELETE, 'regulation'), async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    await pool.execute('DELETE FROM regulations WHERE id = ?', [req.params.id]);

    // 触发BM25索引刷新（防抖，不阻塞响应）
    try {
      const { debouncedRefreshBM25Index } = await import('../services/lawQAAgent.js');
      debouncedRefreshBM25Index();
      console.log('[Knowledge] 已触发BM25索引刷新');
    } catch (error) {
      console.error('[Knowledge] BM25索引刷新触发失败:', error.message);
      // 不影响删除流程
    }

    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取智能知识页（Policy Wiki Lite）
router.get('/wiki-pages', async (req, res) => {
  try {
    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    const { type = '', q = '' } = req.query;
    const params = [];
    const where = ["status = 'published'"];

    if (type) {
      where.push('page_type = ?');
      params.push(type);
    }

    if (q) {
      const like = `%${String(q).replace(/[\\%_]/g, match => `\\${match}`)}%`;
      where.push("(title LIKE ? ESCAPE '\\\\' OR summary LIKE ? ESCAPE '\\\\' OR keywords_text LIKE ? ESCAPE '\\\\')");
      params.push(like, like, like);
    }

    const [rows] = await pool.execute(
      `SELECT id, source_regulation_id, slug, title, page_type, summary, content,
              keywords_text, source_refs, char_count, updated_at
       FROM policy_wiki_pages
       WHERE ${where.join(' AND ')}
       ORDER BY
         FIELD(page_type, 'scenario', 'topic', 'law_summary', 'chapter_summary', 'article_explain'),
         updated_at DESC,
         title
       LIMIT 500`,
      params
    );

    res.json({
      success: true,
      data: rows.map(row => ({
        id: row.id,
        source_regulation_id: row.source_regulation_id,
        slug: row.slug,
        title: row.title,
        page_type: row.page_type,
        summary: row.summary,
        content: row.content,
        keywords_text: row.keywords_text,
        source_refs: typeof row.source_refs === 'string' ? JSON.parse(row.source_refs || '[]') : (row.source_refs || []),
        char_count: row.char_count,
        updated_at: row.updated_at
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/wiki-pages/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    const [rows] = await pool.execute(
      `SELECT id, source_regulation_id, slug, title, page_type, summary, content,
              keywords_text, source_refs, out_links, char_count, created_at, updated_at
       FROM policy_wiki_pages
       WHERE id = ? AND status = 'published'`,
      [req.params.id]
    );

    if (!rows.length) return res.status(404).json({ success: false, error: '智能知识页不存在' });
    const row = rows[0];
    res.json({
      success: true,
      data: {
        ...row,
        source_refs: typeof row.source_refs === 'string' ? JSON.parse(row.source_refs || '[]') : (row.source_refs || []),
        out_links: typeof row.out_links === 'string' ? JSON.parse(row.out_links || '[]') : (row.out_links || [])
      }
    });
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

// ========== 搜索建议 ==========

/**
 * GET /api/knowledge/search-suggestions
 * 获取搜索建议（历史高频问题 + 法规标题 + 预设常见问题）
 */
router.get('/search-suggestions', async (req, res) => {
  try {
    const { q, limit = 10 } = req.query;

    // 至少输入2个字符才返回建议
    if (!q || q.length < 2) {
      return res.json({ success: true, data: [] });
    }

    const pool = await getPool();
    const suggestions = [];

    // 1. 历史高频问题（Top 5）
    try {
      const [historyQuestions] = await pool.execute(
        `SELECT question, COUNT(*) as count
         FROM qa_history
         WHERE question LIKE ?
         GROUP BY question
         ORDER BY count DESC
         LIMIT 5`,
        [`%${q}%`]
      );

      suggestions.push(...historyQuestions.map(item => ({
        text: item.question,
        source: 'history',
        count: item.count
      })));
    } catch (error) {
      console.warn('[Search Suggestions] 历史问题查询失败:', error.message);
    }

    // 2. 法规标题（Top 3）
    try {
      const [regulations] = await pool.execute(
        `SELECT title
         FROM regulations
         WHERE title LIKE ? AND status = 'active' AND is_clause = FALSE
         LIMIT 3`,
        [`%${q}%`]
      );

      suggestions.push(...regulations.map(item => ({
        text: item.title,
        source: 'regulation'
      })));
    } catch (error) {
      console.warn('[Search Suggestions] 法规标题查询失败:', error.message);
    }

    // 3. 预设常见问题（Top 2）
    const matchedCommon = commonQuestions
      .filter(question => question.includes(q))
      .slice(0, 2);

    suggestions.push(...matchedCommon.map(text => ({
      text,
      source: 'common'
    })));

    // 去重（按 text 字段）并限制数量
    const uniqueSuggestions = Array.from(
      new Map(suggestions.map(item => [item.text, item])).values()
    ).slice(0, parseInt(limit));

    res.json({ success: true, data: uniqueSuggestions });
  } catch (error) {
    console.error('[Search Suggestions] 获取建议失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 智能问答（使用法规问答智能体）=========

router.post('/qa/ask-enhanced', async (req, res) => {
  try {
    const { question, context = {} } = req.body;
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
    const { question, context = {} } = req.body;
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
    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    for await (const event of answerQAStream(question, {
      signal: abortController.signal,
      sessionId: context.sessionId || req.body.sessionId || null
    })) {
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

// ========== 问答历史记录管理 ==========

// GET /api/knowledge/qa/history - 查询历史（分页）
router.get('/qa/history', async (req, res) => {
  try {
    const { page = 1, pageSize = 20, search = '' } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(pageSize);

    const pool = await getPool();

    // 构建查询条件
    let whereClause = '1=1';
    const params = [];

    if (search) {
      whereClause += ' AND question LIKE ?';
      params.push(`%${search}%`);
    }

    // 查询总数
    const [countResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM qa_history WHERE ${whereClause}`,
      params
    );

    // 查询数据
    const [rows] = await pool.execute(
      `SELECT id, question, LEFT(answer, 200) as answer_preview,
              sources, response_time_ms as response_time, created_at
       FROM qa_history
       WHERE ${whereClause}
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
  } catch (error) {
    console.error('[QA History] 查询失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/knowledge/qa/history/stats - 统计分析
router.get('/qa/history/stats', async (req, res) => {
  try {
    const pool = await getPool();

    // 高频问题 Top 10
    const [topQuestions] = await pool.execute(
      `SELECT question, COUNT(*) as count
       FROM qa_history
       GROUP BY question
       ORDER BY count DESC
       LIMIT 10`
    );

    // 平均响应时间
    const [avgTime] = await pool.execute(
      `SELECT AVG(response_time_ms) as avg_response_time,
              MIN(response_time_ms) as min_response_time,
              MAX(response_time_ms) as max_response_time
       FROM qa_history`
    );

    // 每日问答量（最近7天）
    const [dailyCount] = await pool.execute(
      `SELECT DATE(created_at) as date, COUNT(*) as count
       FROM qa_history
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
       GROUP BY DATE(created_at)
       ORDER BY date DESC`
    );

    // 总问答数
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
    console.error('[QA History] 统计失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE /api/knowledge/qa/history/:id - 删除单条记录
router.delete('/qa/history/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.execute(
      'DELETE FROM qa_history WHERE id = ?',
      [req.params.id]
    );

    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    console.error('[QA History] 删除失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE /api/knowledge/qa/history - 批量删除
router.delete('/qa/history', async (req, res) => {
  try {
    const { beforeDate } = req.body;
    const pool = await getPool();

    if (beforeDate) {
      await pool.execute(
        'DELETE FROM qa_history WHERE created_at < ?',
        [beforeDate]
      );
      res.json({ success: true, message: `已删除 ${beforeDate} 之前的记录` });
    } else {
      res.status(400).json({ success: false, error: '请提供 beforeDate 参数' });
    }
  } catch (error) {
    console.error('[QA History] 批量删除失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 批量管理 ==========

// 手动刷新BM25索引
router.post('/admin/refresh-index', auditMiddleware(AUDIT_ACTIONS.REFRESH_INDEX), async (req, res) => {
  try {
    const { refreshBM25Index, getBM25IndexStatus } = await import('../services/lawQAAgent.js');

    await refreshBM25Index();
    const status = getBM25IndexStatus();

    res.json({
      success: true,
      message: 'BM25索引刷新成功',
      status
    });
  } catch (error) {
    console.error('[Admin] 索引刷新失败:', error);
    res.status(500).json({ success: false, error: '索引刷新失败', details: error.message });
  }
});

// 查询索引状态
router.get('/admin/index-status', async (req, res) => {
  try {
    const { getBM25IndexStatus } = await import('../services/lawQAAgent.js');
    const pool = await getPool();
    await ensureKnowledgeEmbeddingTables(pool);
    await ensurePolicyGraphTables(pool);
    const status = getBM25IndexStatus();
    const [[embeddingStats]] = await pool.execute(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN source_type = 'policy_wiki' AND status = 'ready' THEN 1 ELSE 0 END) AS wiki_ready,
        SUM(CASE WHEN source_type = 'knowledge_chunk' AND status = 'ready' THEN 1 ELSE 0 END) AS chunk_ready,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS errors,
        MAX(updated_at) AS last_updated
      FROM kb_embeddings
    `);
    const [[graphStats]] = await pool.execute(`
      SELECT
        (SELECT COUNT(*) FROM kb_entities WHERE status = 'active') AS entities,
        (SELECT COUNT(*) FROM kb_relations) AS relations,
        (SELECT COUNT(*) FROM kb_chunk_entities) AS source_entity_links,
        (SELECT COUNT(*) FROM kb_graph_edges) AS graph_edges
    `);

    res.json({
      success: true,
      status: {
        ...status,
        denseRetrieval: {
          enabled: process.env.ENABLE_DENSE_RETRIEVAL !== 'false',
          model: process.env.LLM_PROVIDER === 'internal'
            ? (process.env.LLM_INTERNAL_EMBED_MODEL || process.env.LLM_EMBED_MODEL || '')
            : (process.env.LLM_EMBED_MODEL || ''),
          total: Number(embeddingStats?.total || 0),
          wikiReady: Number(embeddingStats?.wiki_ready || 0),
          chunkReady: Number(embeddingStats?.chunk_ready || 0),
          errors: Number(embeddingStats?.errors || 0),
          lastUpdated: embeddingStats?.last_updated || null
        },
        graph: {
          enabled: process.env.ENABLE_GRAPH_RETRIEVAL !== 'false',
          entities: Number(graphStats?.entities || 0),
          relations: Number(graphStats?.relations || 0),
          sourceEntityLinks: Number(graphStats?.source_entity_links || 0),
          graphEdges: Number(graphStats?.graph_edges || 0)
        }
      }
    });
  } catch (error) {
    console.error('[Admin] 获取索引状态失败:', error);
    res.status(500).json({ success: false, error: '获取索引状态失败', details: error.message });
  }
});

// 混合检索诊断：用于管理端验证 Wiki / 向量 / 图谱 / Chunk 是否真正参与召回
router.post('/admin/retrieval-preview', async (req, res) => {
  try {
    const query = String(req.body?.query || req.body?.question || '').trim();
    if (!query) {
      return res.status(400).json({ success: false, error: '请输入要诊断的问题' });
    }

    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    await ensureKnowledgeChunkTables(pool);
    await ensureKnowledgeEmbeddingTables(pool);
    await ensurePolicyGraphTables(pool);

    const fused = await enrichWithKnowledgeChunks(query, [], {
      pool,
      route: req.body?.route || '',
      chunkLimit: Math.min(Math.max(Number(req.body?.limit || 12), 4), 30),
      denseLimit: 12,
      graphLimit: 12,
      wikiLimit: 10
    });

    const results = fused.slice(0, 12).map((item, index) => {
      const metadata = item.doc?.metadata || {};
      const graphPath = metadata.graphPath || null;
      return {
        rank: index + 1,
        id: item.doc?.id || item.id,
        title: metadata.title || item.doc?.title || '',
        clauseNumber: metadata.clauseNumber || '',
        retrievalSource: item.retrievalSource || metadata.retrievalSource || 'unknown',
        retrievalSources: item.retrievalSources || [item.retrievalSource || metadata.retrievalSource || 'unknown'],
        score: Number(item.hybridScore || item.score || 0),
        pageType: metadata.pageType || '',
        sourceRefs: metadata.sourceRefs || [],
        graphPath: graphPath ? {
          entityName: graphPath.entity?.name || '',
          entityType: graphPath.entity?.type || '',
          relationType: graphPath.relationType || '',
          hop: graphPath.hop ?? null
        } : null,
        preview: String(item.doc?.text || '').replace(/\s+/g, ' ').slice(0, 220)
      };
    });

    res.json({
      success: true,
      query,
      data: {
        total: fused.length,
        results
      }
    });
  } catch (error) {
    console.error('[Admin] 检索诊断失败:', error);
    res.status(500).json({ success: false, error: '检索诊断失败', details: error.message });
  }
});

// 重建轻量政策图谱（MySQL Graph Lite；后续可同步到 Neo4j）
router.post('/admin/rebuild-graph', auditMiddleware(AUDIT_ACTIONS.REFRESH_INDEX), async (req, res) => {
  try {
    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    await ensureKnowledgeChunkTables(pool);
    await ensurePolicyGraphTables(pool);

    const result = await rebuildPolicyGraph(pool);

    res.json({
      success: true,
      message: '政策图谱重建完成',
      data: result
    });
  } catch (error) {
    console.error('[Admin] 政策图谱重建失败:', error);
    res.status(500).json({ success: false, error: '政策图谱重建失败', details: error.message });
  }
});

// 重建知识库向量索引（MySQL fallback；后续可切换到 Qdrant）
router.post('/admin/rebuild-embeddings', auditMiddleware(AUDIT_ACTIONS.REFRESH_INDEX), async (req, res) => {
  try {
    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    await ensureKnowledgeChunkTables(pool);
    await ensureKnowledgeEmbeddingTables(pool);
    await ensurePolicyGraphTables(pool);

    const result = await rebuildKnowledgeEmbeddings(pool, {
      force: req.body?.force === true,
      limit: Number(req.body?.limit || 0),
      sourceTypes: Array.isArray(req.body?.sourceTypes) && req.body.sourceTypes.length
        ? req.body.sourceTypes
        : undefined
    });

    res.json({
      success: true,
      message: '知识库向量索引重建完成',
      data: result
    });
  } catch (error) {
    console.error('[Admin] 向量索引重建失败:', error);
    res.status(500).json({ success: false, error: '向量索引重建失败', details: error.message });
  }
});

// 获取统计信息
router.post('/admin/rebuild-retrieval-indexes', auditMiddleware(AUDIT_ACTIONS.REFRESH_INDEX), async (req, res) => {
  try {
    const result = await rebuildKnowledgeRetrievalIndexes({
      forceEmbeddings: req.body?.forceEmbeddings === true,
      embeddingLimit: Number(req.body?.embeddingLimit || 0)
    });

    res.json({
      success: true,
      message: '知识库检索索引维护完成',
      data: result
    });
  } catch (error) {
    console.error('[Admin] 知识库检索索引维护失败:', error);
    res.status(500).json({ success: false, error: '知识库检索索引维护失败', details: error.message });
  }
});

router.get('/admin/maintenance-status', async (req, res) => {
  res.json({
    success: true,
    data: getKnowledgeMaintenanceStatus()
  });
});

router.post('/admin/build-audit', async (req, res) => {
  try {
    const queries = Array.isArray(req.body?.queries)
      ? req.body.queries.map(q => String(q || '').trim()).filter(Boolean)
      : [];
    const result = await auditKnowledgeBuild({
      queries,
      limit: Number(req.body?.limit || 12),
      top: Number(req.body?.top || 5)
    });

    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    console.error('[Admin] 知识库构建验收失败:', error);
    res.status(500).json({ success: false, error: '知识库构建验收失败', details: error.message });
  }
});

router.get('/stats', async (req, res) => {
  try {
    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    await ensureKnowledgeChunkTables(pool);
    await ensureKnowledgeEmbeddingTables(pool);
    
    // 按法规类型和内部级别统计
    const [rows] = await pool.execute(`
      SELECT 
        regulation_type,
        internal_level,
        COUNT(*) as count
      FROM regulations 
      WHERE status = 'active'
        AND (is_clause IS NULL OR is_clause = 0)
      GROUP BY regulation_type, internal_level
    `);
    const [[wikiStats]] = await pool.execute(`
      SELECT
        COUNT(*) AS wiki_pages,
        SUM(CASE WHEN page_type = 'scenario' THEN 1 ELSE 0 END) AS wiki_scenarios,
        SUM(CASE WHEN page_type = 'topic' THEN 1 ELSE 0 END) AS wiki_topics
      FROM policy_wiki_pages
      WHERE status = 'published'
    `);
    const [[chunkStats]] = await pool.execute(`
      SELECT COUNT(*) AS knowledge_chunks
      FROM knowledge_chunks
    `);
    const [[embeddingStats]] = await pool.execute(`
      SELECT
        COUNT(*) AS embeddings,
        SUM(CASE WHEN source_type = 'policy_wiki' AND status = 'ready' THEN 1 ELSE 0 END) AS wiki_embeddings,
        SUM(CASE WHEN source_type = 'knowledge_chunk' AND status = 'ready' THEN 1 ELSE 0 END) AS chunk_embeddings
      FROM kb_embeddings
    `);
    const [[graphStats]] = await pool.execute(`
      SELECT
        (SELECT COUNT(*) FROM kb_entities WHERE status = 'active') AS graph_entities,
        (SELECT COUNT(*) FROM kb_relations) AS graph_relations,
        (SELECT COUNT(*) FROM kb_chunk_entities) AS graph_links
    `);
    
    const stats = {
      national: 0,
      internal_1: 0,
      internal_2: 0,
      internal_3: 0,
      internal_4: 0,
      internal_other: 0,
      total: 0,
      wiki_pages: Number(wikiStats?.wiki_pages || 0),
      wiki_scenarios: Number(wikiStats?.wiki_scenarios || 0),
      wiki_topics: Number(wikiStats?.wiki_topics || 0),
      knowledge_chunks: Number(chunkStats?.knowledge_chunks || 0),
      embeddings: Number(embeddingStats?.embeddings || 0),
      wiki_embeddings: Number(embeddingStats?.wiki_embeddings || 0),
      chunk_embeddings: Number(embeddingStats?.chunk_embeddings || 0),
      graph_entities: Number(graphStats?.graph_entities || 0),
      graph_relations: Number(graphStats?.graph_relations || 0),
      graph_links: Number(graphStats?.graph_links || 0)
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
router.post('/clear-all', optionalAuthenticateToken, async (req, res) => {
  const { password, confirm } = req.body || {};
  const ADMIN_PASSWORD = process.env.ADMIN_CLEAR_PASSWORD || '1qaz2wsx';
  const isAdmin = req.user?.role === 'admin';
  if (!isAdmin && password !== ADMIN_PASSWORD) {
    return res.status(403).json({ success: false, error: '需要管理员权限或正确的清空密码' });
  }
  if (isAdmin && confirm !== 'CLEAR_KNOWLEDGE_BASE') {
    return res.status(400).json({ success: false, error: '请提交清空确认标记' });
  }
  try {
    const pool = await getPool();
    await ensurePolicyWikiTables(pool);
    await ensureKnowledgeChunkTables(pool);
    await ensureKnowledgeEmbeddingTables(pool);
    await ensurePolicyGraphTables(pool);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const clearResult = await clearKnowledgeTables(conn);
      await conn.commit();
      try {
        const { refreshBM25Index } = await import('../services/lawQAAgent.js');
        await refreshBM25Index();
      } catch (indexError) {
        console.warn('[Knowledge] clear-all BM25 refresh failed:', indexError?.message || indexError);
      }
      res.json({
        success: true,
        message: '已清空知识库',
        stats: {
          tables: clearResult.deletedTables,
          skippedTables: clearResult.skippedTables
        }
      });
    } catch (error) {
      try { await conn.rollback(); } catch {}
      throw error;
    } finally {
      conn.release();
    }
  } catch (e) {
    console.error('[Knowledge] clear-all failed:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

// ========== 法规版本管理 ==========

/**
 * POST /api/knowledge/regulations/:id/revise
 * 创建法规的修订版本
 */
router.post('/regulations/:id/revise', async (req, res) => {
  try {
    const { id } = req.params;
    const { revision_notes, effective_date } = req.body;

    // 检查权限（仅admin）
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, error: '仅管理员可以创建修订版本' });
    }

    const pool = await getPool();
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      // 1. 读取原法规
      const [oldRegRows] = await conn.execute(
        'SELECT * FROM regulations WHERE id = ?',
        [id]
      );

      if (oldRegRows.length === 0) {
        await conn.rollback();
        return res.status(404).json({ success: false, error: '法规不存在' });
      }

      const oldReg = oldRegRows[0];

      // 检查是否已经是修订或废止状态
      if (oldReg.status !== 'active') {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          error: `该法规状态为"${oldReg.status}"，无法创建修订版本`
        });
      }

      // 2. 计算新版本号（主版本号+1）
      const oldVersion = oldReg.version || '1.0';
      const versionParts = oldVersion.split('.');
      const majorVersion = parseInt(versionParts[0]) || 1;
      const newVersion = `${majorVersion + 1}.0`;

      // 3. 创建新版本（复制内容）
      const { v4: uuidv4 } = await import('uuid');
      const newRegId = uuidv4();

      await conn.execute(
        `INSERT INTO regulations
         (id, title, content, category, regulation_type, internal_level,
          version, status, effective_date_v2, revision_notes, source_file, is_clause, parent_regulation_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, FALSE, NULL)`,
        [
          newRegId,
          oldReg.title,
          oldReg.content,
          oldReg.category,
          oldReg.regulation_type,
          oldReg.internal_level,
          newVersion,
          effective_date || new Date().toISOString().split('T')[0],
          revision_notes || '',
          oldReg.source_file
        ]
      );

      // 4. 更新旧版本状态为 'revised'，设置 superseded_by
      await conn.execute(
        'UPDATE regulations SET status = ?, superseded_by = ? WHERE id = ?',
        ['revised', newRegId, id]
      );

      // 5. 如果有条款，也复制条款
      const [clauses] = await conn.execute(
        'SELECT * FROM regulations WHERE parent_regulation_id = ? AND is_clause = TRUE',
        [id]
      );

      for (const clause of clauses) {
        const newClauseId = uuidv4();
        await conn.execute(
          `INSERT INTO regulations
           (id, title, content, category, regulation_type, internal_level,
            version, status, is_clause, clause_number, chapter, parent_regulation_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active', TRUE, ?, ?, ?)`,
          [
            newClauseId,
            clause.title,
            clause.content,
            clause.category,
            clause.regulation_type,
            clause.internal_level,
            newVersion,
            clause.clause_number,
            clause.chapter,
            newRegId
          ]
        );

        // 更新旧条款状态
        await conn.execute(
          'UPDATE regulations SET status = ? WHERE id = ?',
          ['revised', clause.id]
        );
      }

      // 6. 记录版本历史
      await conn.execute(
        `INSERT INTO regulation_changelog
         (regulation_id, old_version, new_version, change_type, change_description, changed_by)
         VALUES (?, ?, ?, 'revised', ?, ?)`,
        [newRegId, oldVersion, newVersion, revision_notes || '创建修订版本', req.user?.id || null]
      );

      await conn.commit();

      // 7. 刷新BM25索引（异步，不阻塞响应）
      try {
        const { debouncedRefreshBM25Index } = await import('../services/lawQAAgent.js');
        debouncedRefreshBM25Index();
        console.log('[Knowledge] 已触发BM25索引刷新');
      } catch (error) {
        console.error('[Knowledge] BM25索引刷新触发失败:', error.message);
      }

      res.json({
        success: true,
        message: '修订版本创建成功',
        data: {
          old_regulation_id: id,
          new_regulation_id: newRegId,
          old_version: oldVersion,
          new_version: newVersion,
          clauses_copied: clauses.length
        }
      });
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error('[Knowledge] 创建修订版本失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/knowledge/regulations/:id/history
 * 查看法规的版本历史
 */
router.get('/regulations/:id/history', async (req, res) => {
  try {
    const { id } = req.params;
    const pool = await getPool();

    // 1. 获取当前法规信息
    const [currentReg] = await pool.execute(
      'SELECT id, title, version, status, effective_date_v2, revision_notes, superseded_by FROM regulations WHERE id = ?',
      [id]
    );

    if (currentReg.length === 0) {
      return res.status(404).json({ success: false, error: '法规不存在' });
    }

    const current = currentReg[0];
    const versions = [current];

    // 2. 向前追溯：找到所有被当前版本替代的旧版本
    let currentId = id;
    const visited = new Set([id]);

    while (true) {
      const [prevVersions] = await pool.execute(
        'SELECT id, title, version, status, effective_date_v2, revision_notes, superseded_by FROM regulations WHERE superseded_by = ? AND id NOT IN (?)',
        [currentId, Array.from(visited)]
      );

      if (prevVersions.length === 0) break;

      for (const prev of prevVersions) {
        if (!visited.has(prev.id)) {
          versions.push(prev);
          visited.add(prev.id);
        }
      }

      currentId = prevVersions[0].id;
    }

    // 3. 向后追溯：找到替代当前版本的新版本
    currentId = id;

    while (current.superseded_by) {
      if (visited.has(current.superseded_by)) break;

      const [nextVersion] = await pool.execute(
        'SELECT id, title, version, status, effective_date_v2, revision_notes, superseded_by FROM regulations WHERE id = ?',
        [current.superseded_by]
      );

      if (nextVersion.length === 0) break;

      versions.push(nextVersion[0]);
      visited.add(nextVersion[0].id);
      current.superseded_by = nextVersion[0].superseded_by;
    }

    // 4. 获取变更日志
    const regulationIds = versions.map(v => v.id);
    const [changelog] = await pool.execute(
      `SELECT regulation_id, old_version, new_version, change_type, change_description, changed_at
       FROM regulation_changelog
       WHERE regulation_id IN (${regulationIds.map(() => '?').join(',')})
       ORDER BY changed_at DESC`,
      regulationIds
    );

    // 5. 按版本号排序（降序）
    versions.sort((a, b) => {
      const versionA = parseFloat(a.version || '0');
      const versionB = parseFloat(b.version || '0');
      return versionB - versionA;
    });

    res.json({
      success: true,
      data: {
        versions,
        changelog,
        total: versions.length
      }
    });
  } catch (error) {
    console.error('[Knowledge] 获取版本历史失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * PUT /api/knowledge/regulations/:id/status
 * 更新法规状态（废止/恢复）
 */
router.put('/regulations/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;

    // 检查权限（仅admin）
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, error: '仅管理员可以更新法规状态' });
    }

    // 验证状态值
    if (!['active', 'abolished'].includes(status)) {
      return res.status(400).json({
        success: false,
        error: '状态值无效，仅支持 active（生效中）或 abolished（已废止）'
      });
    }

    const pool = await getPool();
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      // 1. 检查法规是否存在
      const [regRows] = await conn.execute(
        'SELECT id, title, version, status FROM regulations WHERE id = ?',
        [id]
      );

      if (regRows.length === 0) {
        await conn.rollback();
        return res.status(404).json({ success: false, error: '法规不存在' });
      }

      const reg = regRows[0];
      const oldStatus = reg.status;

      // 2. 更新法规状态
      await conn.execute(
        'UPDATE regulations SET status = ? WHERE id = ?',
        [status, id]
      );

      // 3. 如果废止，同时废止所有条款
      if (status === 'abolished') {
        await conn.execute(
          'UPDATE regulations SET status = ? WHERE parent_regulation_id = ? AND is_clause = TRUE',
          ['abolished', id]
        );
      } else if (status === 'active' && oldStatus === 'abolished') {
        // 如果恢复，同时恢复所有条款
        await conn.execute(
          'UPDATE regulations SET status = ? WHERE parent_regulation_id = ? AND is_clause = TRUE',
          ['active', id]
        );
      }

      // 4. 记录变更日志
      const changeType = status === 'abolished' ? 'abolished' : 'restored';
      await conn.execute(
        `INSERT INTO regulation_changelog
         (regulation_id, old_version, new_version, change_type, change_description, changed_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, reg.version, reg.version, changeType, reason || `状态变更：${oldStatus} → ${status}`, req.user?.id || null]
      );

      await conn.commit();

      // 5. 刷新BM25索引（异步）
      try {
        const { debouncedRefreshBM25Index } = await import('../services/lawQAAgent.js');
        debouncedRefreshBM25Index();
        console.log('[Knowledge] 已触发BM25索引刷新');
      } catch (error) {
        console.error('[Knowledge] BM25索引刷新触发失败:', error.message);
      }

      res.json({
        success: true,
        message: `法规状态已更新为"${status}"`,
        data: {
          regulation_id: id,
          old_status: oldStatus,
          new_status: status
        }
      });
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error('[Knowledge] 更新法规状态失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 导出功能 ==========

/**
 * POST /api/knowledge/export-regulations
 * 导出法规（Word/Markdown）
 */
router.post('/export-regulations', async (req, res) => {
  try {
    const { regulationIds, format = 'word' } = req.body;

    if (!regulationIds || !Array.isArray(regulationIds) || regulationIds.length === 0) {
      return res.status(400).json({ success: false, error: '请提供要导出的法规ID列表' });
    }

    if (regulationIds.length > 100) {
      return res.status(400).json({ success: false, error: '单次最多导出100条法规' });
    }

    const pool = await getPool();

    // 查询法规数据
    const placeholders = regulationIds.map(() => '?').join(',');
    const [regulations] = await pool.execute(
      `SELECT id, title, content, category, regulation_type, internal_level,
              version, status, effective_date_v2, revision_notes, created_at
       FROM regulations
       WHERE id IN (${placeholders}) AND is_clause = FALSE
       ORDER BY created_at DESC`,
      regulationIds
    );

    if (regulations.length === 0) {
      return res.status(404).json({ success: false, error: '未找到指定的法规' });
    }

    if (format === 'word') {
      // 导出为Word文档
      const { Document, Paragraph, TextRun, HeadingLevel, AlignmentType } = await import('docx');
      const { Packer } = await import('docx');

      const sections = [];

      for (const reg of regulations) {
        // 标题
        sections.push(
          new Paragraph({
            text: reg.title,
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 400, after: 200 }
          })
        );

        // 元数据
        const metadata = [];
        if (reg.regulation_type === 'national') {
          metadata.push('类型: 国家法规');
        } else if (reg.regulation_type === 'internal') {
          metadata.push(`类型: 内部法规 (${reg.internal_level}级)`);
        }
        if (reg.category) metadata.push(`分类: ${reg.category}`);
        if (reg.version) metadata.push(`版本: ${reg.version}`);
        if (reg.status) metadata.push(`状态: ${reg.status === 'active' ? '生效中' : reg.status === 'revised' ? '已修订' : '已废止'}`);
        if (reg.effective_date_v2) metadata.push(`生效日期: ${reg.effective_date_v2}`);

        sections.push(
          new Paragraph({
            children: [
              new TextRun({
                text: metadata.join(' | '),
                size: 20,
                color: '666666'
              })
            ],
            spacing: { after: 200 }
          })
        );

        if (reg.revision_notes) {
          sections.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: '修订说明: ',
                  bold: true,
                  size: 20
                }),
                new TextRun({
                  text: reg.revision_notes,
                  size: 20
                })
              ],
              spacing: { after: 200 }
            })
          );
        }

        // 正文内容（按段落分割）
        const contentLines = (reg.content || '').split('\n');
        for (const line of contentLines) {
          if (line.trim()) {
            sections.push(
              new Paragraph({
                text: line.trim(),
                spacing: { after: 100 }
              })
            );
          }
        }

        // 分隔线
        sections.push(
          new Paragraph({
            text: '',
            spacing: { before: 400, after: 400 },
            border: {
              bottom: {
                color: 'CCCCCC',
                space: 1,
                style: 'single',
                size: 6
              }
            }
          })
        );
      }

      const doc = new Document({
        sections: [{
          properties: {},
          children: sections
        }]
      });

      const buffer = await Packer.toBuffer(doc);

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `regulations_export_${timestamp}.docx`;

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.send(buffer);

    } else if (format === 'markdown') {
      // 导出为Markdown
      let markdown = '# 法规导出\n\n';
      markdown += `导出时间: ${new Date().toLocaleString('zh-CN')}\n\n`;
      markdown += `共 ${regulations.length} 条法规\n\n`;
      markdown += '---\n\n';

      for (const reg of regulations) {
        markdown += `## ${reg.title}\n\n`;

        const metadata = [];
        if (reg.regulation_type === 'national') {
          metadata.push('**类型**: 国家法规');
        } else if (reg.regulation_type === 'internal') {
          metadata.push(`**类型**: 内部法规 (${reg.internal_level}级)`);
        }
        if (reg.category) metadata.push(`**分类**: ${reg.category}`);
        if (reg.version) metadata.push(`**版本**: ${reg.version}`);
        if (reg.status) {
          const statusText = reg.status === 'active' ? '生效中' : reg.status === 'revised' ? '已修订' : '已废止';
          metadata.push(`**状态**: ${statusText}`);
        }
        if (reg.effective_date_v2) metadata.push(`**生效日期**: ${reg.effective_date_v2}`);

        markdown += metadata.join(' | ') + '\n\n';

        if (reg.revision_notes) {
          markdown += `**修订说明**: ${reg.revision_notes}\n\n`;
        }

        markdown += '### 正文\n\n';
        markdown += (reg.content || '').trim() + '\n\n';
        markdown += '---\n\n';
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `regulations_export_${timestamp}.md`;

      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.send(markdown);

    } else {
      return res.status(400).json({ success: false, error: '不支持的导出格式' });
    }

  } catch (error) {
    console.error('[Knowledge] 导出法规失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/knowledge/export-qa-history
 * 导出问答历史（Excel/CSV）
 */
router.post('/export-qa-history', async (req, res) => {
  try {
    const { format = 'csv', startDate, endDate } = req.body;

    if (!startDate || !endDate) {
      return res.status(400).json({ success: false, error: '请提供时间范围（startDate, endDate）' });
    }

    const pool = await getPool();

    // 查询问答历史
    const [history] = await pool.execute(
      `SELECT id, question, answer, sources, response_time_ms, created_at
       FROM qa_history
       WHERE created_at >= ? AND created_at <= ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [startDate, endDate + ' 23:59:59']
    );

    if (history.length === 0) {
      return res.status(404).json({ success: false, error: '指定时间范围内没有问答记录' });
    }

    if (format === 'csv') {
      // 导出为CSV（UTF-8 BOM，支持Excel）
      const BOM = '﻿';
      let csv = BOM + '问题,答案,引用法规,响应时间(ms),提问时间\n';

      for (const item of history) {
        const question = (item.question || '').replace(/"/g, '""');
        const answer = (item.answer || '').replace(/"/g, '""').replace(/\n/g, ' ');

        let sources = '';
        try {
          const sourcesData = typeof item.sources === 'string' ? JSON.parse(item.sources) : item.sources;
          if (Array.isArray(sourcesData)) {
            sources = sourcesData.map(s => s.title || s.regulation_title || '').join('; ');
          }
        } catch (e) {
          sources = '';
        }
        sources = sources.replace(/"/g, '""');

        const responseTime = item.response_time_ms || 0;
        const createdAt = new Date(item.created_at).toLocaleString('zh-CN');

        csv += `"${question}","${answer}","${sources}",${responseTime},"${createdAt}"\n`;
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `qa_history_${startDate}_${endDate}_${timestamp}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.send(csv);

    } else if (format === 'excel') {
      // 导出为Excel（使用简单的XML格式）
      let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
      xml += '<?mso-application progid="Excel.Sheet"?>\n';
      xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n';
      xml += ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
      xml += '<Worksheet ss:Name="问答历史">\n';
      xml += '<Table>\n';

      // 表头
      xml += '<Row>\n';
      xml += '<Cell><Data ss:Type="String">问题</Data></Cell>\n';
      xml += '<Cell><Data ss:Type="String">答案</Data></Cell>\n';
      xml += '<Cell><Data ss:Type="String">引用法规</Data></Cell>\n';
      xml += '<Cell><Data ss:Type="String">响应时间(ms)</Data></Cell>\n';
      xml += '<Cell><Data ss:Type="String">提问时间</Data></Cell>\n';
      xml += '</Row>\n';

      // 数据行
      for (const item of history) {
        xml += '<Row>\n';

        const question = (item.question || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        xml += `<Cell><Data ss:Type="String">${question}</Data></Cell>\n`;

        const answer = (item.answer || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, ' ');
        xml += `<Cell><Data ss:Type="String">${answer}</Data></Cell>\n`;

        let sources = '';
        try {
          const sourcesData = typeof item.sources === 'string' ? JSON.parse(item.sources) : item.sources;
          if (Array.isArray(sourcesData)) {
            sources = sourcesData.map(s => s.title || s.regulation_title || '').join('; ');
          }
        } catch (e) {
          sources = '';
        }
        sources = sources.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        xml += `<Cell><Data ss:Type="String">${sources}</Data></Cell>\n`;

        xml += `<Cell><Data ss:Type="Number">${item.response_time_ms || 0}</Data></Cell>\n`;

        const createdAt = new Date(item.created_at).toLocaleString('zh-CN');
        xml += `<Cell><Data ss:Type="String">${createdAt}</Data></Cell>\n`;

        xml += '</Row>\n';
      }

      xml += '</Table>\n';
      xml += '</Worksheet>\n';
      xml += '</Workbook>\n';

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `qa_history_${startDate}_${endDate}_${timestamp}.xls`;

      res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.send(xml);

    } else {
      return res.status(400).json({ success: false, error: '不支持的导出格式' });
    }

  } catch (error) {
    console.error('[Knowledge] 导出问答历史失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
