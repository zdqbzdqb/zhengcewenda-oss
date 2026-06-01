﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { fileURLToPath } from 'url';
import { DOMParser } from '@xmldom/xmldom';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { validateFileType } from '../utils/security.js';
import { auditMiddleware, AUDIT_ACTIONS } from '../middleware/audit.js';
import { exec } from 'child_process';
import { promisify } from 'util';
import AdmZip from 'adm-zip';
import xlsx from 'xlsx';
import { ensureKnowledgeChunkTables, replaceRegulationChunks } from '../services/knowledgeChunkRepository.js';
import { ensurePolicyWikiTables, rebuildPolicyWikiForRegulation } from '../services/policyWikiRepository.js';
import { splitParentChild } from '../services/adaptiveChunker.js';
import { extractDocxWithOfficeCli } from '../services/officeCliExtractor.js';
import { scheduleKnowledgeRetrievalIndexRebuild } from '../services/knowledgeMaintenanceService.js';

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_EXTENSIONS = ['.docx', '.pdf', '.txt', '.md'];
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MAX_ZIP_SIZE = 100 * 1024 * 1024;
const VALID_REGULATION_TYPES = new Set(['national', 'internal']);
const VALID_INTERNAL_LEVELS = new Set([1, 2, 3, 4]);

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

// ZIP批量上传配置
const zipStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../../uploads', 'batch');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const id = uuidv4();
    cb(null, id + path.extname(file.originalname));
  }
});

const uploadZip = multer({
  storage: zipStorage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.zip') {
      cb(null, true);
    } else {
      cb(new Error('只支持ZIP格式'), false);
    }
  },
  limits: { fileSize: MAX_ZIP_SIZE }
});

// Excel批量导入配置
const uploadExcel = multer({
  storage: zipStorage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.xlsx' || ext === '.xls' || ext === '.zip') {
      cb(null, true);
    } else {
      cb(new Error('只支持Excel或ZIP格式'), false);
    }
  },
  limits: { fileSize: MAX_ZIP_SIZE }
});

function normalizePdfText(text = '') {
  return text
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getXmlText(element) {
  const texts = [];
  const textNodes = element.getElementsByTagName('w:t');
  for (const node of Array.from(textNodes)) {
    if (node.textContent) texts.push(node.textContent);
  }
  return texts.join('');
}

function cleanDocxCellText(text = '') {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function renderDocxTable(tableData = [], tableIndex = 1) {
  const rows = tableData
    .map(row => row.map(cleanDocxCellText))
    .filter(row => row.some(Boolean));
  if (!rows.length) return '';

  const maxCols = Math.max(...rows.map(row => row.length));
  const normalizedRows = rows.map(row => {
    const copy = [...row];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });
  const headers = normalizedRows[0].map((cell, index) => cell || `列${index + 1}`);
  const bodyRows = normalizedRows.slice(1);
  const markdown = [
    `【表格${tableIndex}】`,
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...bodyRows.map(row => `| ${row.join(' | ')} |`)
  ];
  const expanded = bodyRows.map((row, rowIndex) => {
    const pairs = headers
      .map((header, index) => `${header}=${row[index] || ''}`)
      .filter(pair => !pair.endsWith('='));
    return `表格${tableIndex}第${rowIndex + 1}行：${pairs.join('；')}`;
  });

  return [...markdown, ...expanded].filter(Boolean).join('\n');
}

function extractDocxTextFromXml(filePath) {
  const zip = new AdmZip(filePath);
  const docEntry = zip.getEntry('word/document.xml');
  if (!docEntry) throw new Error('DOCX缺少word/document.xml');

  const documentXml = docEntry.getData().toString('utf8');
  const doc = new DOMParser().parseFromString(documentXml, 'text/xml');
  const body = doc.getElementsByTagName('w:body')[0];
  if (!body) throw new Error('DOCX正文为空');

  const parts = [];
  let tableIndex = 0;
  for (const child of Array.from(body.childNodes)) {
    const tag = child.tagName || '';
    if (tag === 'w:p') {
      const text = cleanDocxCellText(getXmlText(child));
      if (text) parts.push(text);
      continue;
    }
    if (tag === 'w:tbl') {
      const tableData = [];
      const rows = child.getElementsByTagName('w:tr');
      for (const row of Array.from(rows)) {
        const cells = row.getElementsByTagName('w:tc');
        tableData.push(Array.from(cells).map(cell => getXmlText(cell)));
      }
      tableIndex += 1;
      const tableText = renderDocxTable(tableData, tableIndex);
      if (tableText) parts.push(tableText);
    }
  }

  return parts.join('\n').trim();
}

async function extractDocxWithTables(filePath) {
  try {
    const officeCliText = await extractDocxWithOfficeCli(filePath);
    if (officeCliText.length >= 20) return officeCliText;
  } catch (error) {
    console.warn('[Import] OfficeCLI DOCX解析失败，尝试内置XML解析:', error.message);
  }

  try {
    const xmlText = extractDocxTextFromXml(filePath);
    if (xmlText.length >= 20) return xmlText;
  } catch (error) {
    console.warn('[Import] DOCX XML解析失败，尝试mammoth兜底:', error.message);
  }
  const result = await mammoth.extractRawText({ path: filePath });
  return String(result.value || '').trim();
}

async function extractPdfWithNode(filePath) {
  const data = await pdfParse(fs.readFileSync(filePath));
  return normalizePdfText(data.text || '');
}

async function extractPdfWithPythonOcr(filePath) {
  const scriptsDir = path.join(__dirname, '../../scripts');
  const tmpOutput = path.join(__dirname, '../../uploads', 'imports', `ocr_${uuidv4()}.txt`);

  try {
    await execAsync(`"${process.env.PYTHON_PATH || 'python3'}" "${path.join(scriptsDir, 'ocr_text.py')}" "${filePath}" "${tmpOutput}"`);
    if (fs.existsSync(tmpOutput)) {
      const content = fs.readFileSync(tmpOutput, 'utf-8');
      fs.unlinkSync(tmpOutput);
      if (/^\[[^\]]*错误/.test(content.trim())) throw new Error(content);
      return content.trim();
    }
    throw new Error('OCR未生成输出文件');
  } catch (error) {
    if (fs.existsSync(tmpOutput)) try { fs.unlinkSync(tmpOutput); } catch (_) {}
    throw error;
  }
}

export async function extractFileContent(filePath, ext) {
  
  if (ext === '.txt' || ext === '.md') {
    return fs.readFileSync(filePath, 'utf-8');
  } else if (ext === '.pdf') {
    let nodeText = '';
    try {
      nodeText = await extractPdfWithNode(filePath);
      if (nodeText.length >= 100) {
        return nodeText;
      }
    } catch (error) {
      console.warn('[Import] Node PDF解析失败，尝试OCR兜底:', error.message);
    }

    try {
      const ocrText = await extractPdfWithPythonOcr(filePath);
      if (ocrText.length > nodeText.length) return ocrText;
    } catch (error) {
      if (!nodeText) {
        throw new Error(`PDF文字提取失败：${error.message}。如为扫描件，请在目标机配置Python OCR依赖，或先转换为可复制文字的PDF/DOCX/TXT。`);
      }
      console.warn('[Import] OCR兜底失败，使用Node PDF解析结果:', error.message);
    }

    return nodeText;
  } else if (ext === '.docx') {
    return extractDocxWithTables(filePath);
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

async function tagImportedClause(pool, clauseData, options = {}) {
  try {
    const { upsertPolicyTaxonomy, tagAndSaveClause } = await import('../services/policyTagRepository.js');
    if (!options.skipTaxonomy) await upsertPolicyTaxonomy(pool);
    await tagAndSaveClause(pool, clauseData, { skipEnsure: options.skipEnsure });
  } catch (error) {
    console.error('[Import] 条款标签保存失败:', error.message);
    throw error;
  }
}

function normalizeImportMeta(input = {}) {
  const rawType = input.regulation_type ?? input.regulationType ?? input.type ?? 'national';
  const regulationType = String(rawType || 'national').trim().toLowerCase();
  if (!VALID_REGULATION_TYPES.has(regulationType)) {
    throw new Error('法规分类必须为 national 或 internal');
  }

  const rawLevel = input.internal_level ?? input.internalLevel ?? input.level ?? null;
  let internalLevel = null;
  if (regulationType === 'internal') {
    internalLevel = Number.parseInt(rawLevel, 10);
    if (!VALID_INTERNAL_LEVELS.has(internalLevel)) {
      throw new Error('内部法规必须选择 1-4 级适用层级');
    }
  }

  return {
    regulationType,
    internalLevel,
    category: regulationType === 'internal' ? '内部法规' : '国家法规'
  };
}

function decodeOriginalName(originalName) {
  let decoded = originalName || '';
  try {
    const utf8 = Buffer.from(decoded, 'binary').toString('utf8');
    if (/[\u4e00-\u9fff]/.test(utf8)) decoded = utf8;
  } catch (_) {}
  return decoded;
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (error) {
    console.warn('[Import] 临时文件清理失败:', error.message);
  }
}

function getImportErrorStatus(error) {
  const message = String(error?.message || '');
  if (/文件过大|LIMIT_FILE_SIZE/i.test(message)) return 413;
  if (/请上传|不支持|无效|必须|只能|格式/i.test(message)) return 400;
  if (/PDF文字提取失败|扫描件|OCR|文字提取|无法提取/i.test(message)) return 422;
  return 500;
}

function runUpload(middleware) {
  return (req, res, next) => {
    middleware(req, res, (error) => {
      if (!error) return next();
      const status = getImportErrorStatus(error);
      res.status(status).json({
        success: false,
        error: error.message || '文件上传失败'
      });
    });
  };
}

async function persistRegulationToKnowledgeBase(pool, options) {
  const {
    content,
    fileName,
    title,
    regulationType,
    internalLevel,
    category,
    effectiveDate = null,
    importSessionPrefix = 'import',
    logPrefix = 'Import'
  } = options;

  const regId = uuidv4();
  const chapters = splitByChapters(content, title);
  let vectorized = 0;
  let clauseCount = 0;
  let chunkIndex = null;
  let wikiIndex = null;
  const clauseRecords = [];
  const { upsertPolicyTaxonomy } = await import('../services/policyTagRepository.js');
  await upsertPolicyTaxonomy(pool);
  await ensureKnowledgeChunkTables(pool);
  await ensurePolicyWikiTables(pool);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    await conn.execute(
      'INSERT INTO regulations (id, title, content, category, status, source_file, effective_date, regulation_type, internal_level) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURDATE()), ?, ?)',
      [regId, title, content, category, 'active', fileName, effectiveDate, regulationType, internalLevel]
    );

    for (let i = 0; i < chapters.length; i++) {
      const chapter = chapters[i];
      const kbId = uuidv4();

      await conn.execute(
        'INSERT INTO knowledge_base (id, question, answer, category, regulation_type, internal_level, keywords, procurement_type, priority_level, parent_id, level, sort_order, import_session, char_count, regulation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, NULL, 1, ?, ?, ?, ?, NOW())',
        [kbId, chapter.title, chapter.content, category, regulationType, internalLevel, '[]', 'all', i, `${importSessionPrefix}-${regId}`, chapter.content.length, regId]
      );
      vectorized++;
    }

    const clauses = await splitIntoDetailedClauses(content, title, regId);
    for (const clause of clauses) {
      const clauseId = uuidv4();
      const clauseTitle = `${title} 第${clause.clauseNumber}条`;

      await conn.execute(
        'INSERT INTO regulations (id, title, content, category, status, regulation_type, internal_level, is_clause, clause_number, chapter, parent_regulation_id) VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?)',
        [clauseId, clauseTitle, clause.fullText, category, 'active', regulationType, internalLevel, clause.clauseNumber, clause.chapter || '', regId]
      );
      await conn.execute(
        'INSERT INTO knowledge_base (id, question, answer, category, regulation_type, internal_level, priority_level, regulation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, 5, ?, NOW())',
        [clauseId, clauseTitle, clause.fullText, category, regulationType, internalLevel, regId]
      );
      await tagImportedClause(conn, {
        id: clauseId,
        title: clauseTitle,
        content: clause.fullText,
        category,
        chapter: clause.chapter || '',
        parent_regulation_id: regId,
        regulation_type: regulationType,
        internal_level: internalLevel
      }, { skipEnsure: true, skipTaxonomy: true });
      clauseRecords.push({
        id: clauseId,
        title: clauseTitle,
        content: clause.fullText,
        fullText: clause.fullText,
        clauseNumber: clause.clauseNumber,
        chapter: clause.chapter || ''
      });
      clauseCount++;
    }

    chunkIndex = await replaceRegulationChunks(conn, {
      regulationId: regId,
      title,
      content,
      category,
      regulationType,
      internalLevel
    }, {
      strategy: process.env.KB_CHUNK_STRATEGY || 'auto',
      enableParentChild: process.env.KB_ENABLE_PARENT_CHILD !== 'false',
      parentChunkSize: process.env.KB_PARENT_CHUNK_SIZE || 3600,
      childChunkSize: process.env.KB_CHILD_CHUNK_SIZE || 520,
      childChunkOverlap: process.env.KB_CHILD_CHUNK_OVERLAP || 80
    });

    wikiIndex = await rebuildPolicyWikiForRegulation(conn, {
      id: regId,
      title,
      content,
      category,
      regulationType,
      internalLevel
    }, clauseRecords);

    await conn.commit();
    console.log(`[${logPrefix}] 已导入 ${title}: ${chapters.length} 个章节, ${clauseCount} 条条款, ${chunkIndex?.totalChunks || 0} 个知识块, ${wikiIndex?.pages || 0} 个Wiki页`);
    return {
      regulationId: regId,
      title,
      totalChars: content.length,
      chapters: chapters.length,
      vectorized,
      clauses: clauseCount,
      chunkIndex,
      wikiIndex,
      category,
      regulationType,
      internalLevel
    };
  } catch (error) {
    try {
      await conn.rollback();
    } catch (rollbackError) {
      console.error(`[${logPrefix}] 事务回滚失败:`, rollbackError.message);
    }
    throw error;
  } finally {
    conn.release();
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
router.post('/upload', authenticateToken, runUpload(upload.single('file')), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: '请上传文件' });
  try {
    const ext = path.extname(req.file.originalname).toLowerCase();
    const content = await extractFileContent(req.file.path, ext);
    const taskId = path.parse(req.file.filename).name;
    const meta = normalizeImportMeta(req.body);
    const originalName = decodeOriginalName(req.file.originalname);
    
    // 保存文件信息到临时存储
    const taskInfo = {
      id: taskId,
      status: 'parsed',
      progressPercent: 20,
      fileName: originalName,
      filePath: req.file.path,
      content: content,
      regulationType: meta.regulationType,
      internalLevel: meta.internalLevel,
      category: meta.category,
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
    safeUnlink(req.file?.path);
    res.status(getImportErrorStatus(e)).json({ success: false, error: e.message });
  }
});

// 2. 导入知识库（原文存储+向量化）
router.post('/:taskId/import', authenticateToken, auditMiddleware(AUDIT_ACTIONS.IMPORT, 'regulation'), async (req, res) => {
  const { taskId } = req.params;
  try {
    const task = global.importTasks?.get(taskId);
    if (!task) return res.status(404).json({ success: false, error: '任务不存在或已过期' });
    task.status = 'importing';
    task.progressPercent = 60;

    const { content, fileName, regulationType, internalLevel, category } = task;
    // 清理文件名：去掉扩展名，修复编码问题
    let title = path.parse(fileName).name;
    // 确保标题是纯UTF-8
    try {
      title = Buffer.from(title).toString('utf8');
    } catch (_) {}
    
    const { getPool } = await import('../models/mysqlModel.js');
    const pool = await getPool();

    const result = await persistRegulationToKnowledgeBase(pool, {
      content,
      fileName,
      title,
      regulationType,
      internalLevel,
      category,
      importSessionPrefix: 'import',
      logPrefix: 'Import'
    });
    task.status = 'completed';
    task.progressPercent = 100;
    task.result = result;

    // 清理临时数据
    global.importTasks.delete(taskId);
    safeUnlink(task.filePath);

    scheduleKnowledgeRetrievalIndexRebuild('single-import');

    res.json({
      success: true,
      data: result
    });
  } catch (e) {
    console.error('[Import] 导入失败:', e);
    const task = global.importTasks?.get(taskId);
    if (task) {
      task.status = 'failed';
      task.error = e.message;
      task.progressPercent = 0;
    }
    res.status(500).json({ success: false, error: e.message });
  }
});

// 获取任务状态
router.get('/:taskId/status', authenticateToken, (req, res) => {
  const task = global.importTasks?.get(req.params.taskId);
  if (!task) return res.status(404).json({ success: false, error: '任务不存在或已过期' });

  res.json({
    success: true,
    data: {
      id: task.id,
      fileName: task.fileName,
      status: task.status || 'parsed',
      progressPercent: task.progressPercent || 0,
      totalChars: task.totalChars || 0,
      result: task.result || null,
      error: task.error || null
    }
  });
});

router.get('/tasks', authenticateToken, (req, res) => {
  const tasks = [];
  for (const [id, task] of (global.importTasks || new Map())) {
    tasks.push({
      id,
      fileName: task.fileName,
      totalChars: task.totalChars,
      status: task.status || 'parsed',
      regulationType: task.regulationType,
      internalLevel: task.internalLevel
    });
  }
  res.json({ success: true, data: tasks });
});

router.post('/chunker/preview', authenticateToken, (req, res) => {
  try {
    const text = String(req.body?.text || '').slice(0, 64 * 1024);
    if (!text.trim()) return res.status(400).json({ success: false, error: '请提供需要预览的文本' });

    const result = splitParentChild(text, req.body?.config || {});
    res.json({
      success: true,
      data: {
        selectedStrategy: result.selectedStrategy,
        profile: result.profile,
        diagnostics: result.diagnostics,
        stats: {
          parentChunks: result.parents.length,
          childChunks: result.children.length,
          avgChildChars: result.children.length
            ? Math.round(result.children.reduce((sum, chunk) => sum + chunk.charCount, 0) / result.children.length)
            : 0
        },
        parents: result.parents.slice(0, 20),
        children: result.children.slice(0, 80)
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. ZIP批量上传
router.post('/batch-zip', authenticateToken, runUpload(uploadZip.single('file')), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: '请上传ZIP文件' });

  const results = {
    success: [],
    failed: [],
    total: 0
  };

  try {
    const zip = new AdmZip(req.file.path);
    const zipEntries = zip.getEntries();

    const meta = normalizeImportMeta(req.body);
    const { getPool } = await import('../models/mysqlModel.js');
    const pool = await getPool();

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;

      const ext = path.extname(entry.entryName).toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        results.failed.push({
          fileName: entry.entryName,
          reason: '不支持的文件格式'
        });
        continue;
      }

      results.total++;

      let tempPath = null;
      try {
        // 解压到临时文件
        tempPath = path.join(__dirname, '../../uploads', 'batch', `temp_${uuidv4()}${ext}`);
        fs.writeFileSync(tempPath, entry.getData());

        // 提取内容
        const content = await extractFileContent(tempPath, ext);

        const fileName = decodeOriginalName(entry.entryName);
        let title = path.parse(fileName).name;

        const result = await persistRegulationToKnowledgeBase(pool, {
          content,
          fileName,
          title,
          regulationType: meta.regulationType,
          internalLevel: meta.internalLevel,
          category: meta.category,
          importSessionPrefix: 'batch',
          logPrefix: 'BatchZip'
        });

        // 清理临时文件
        safeUnlink(tempPath);

        results.success.push({
          fileName: fileName,
          regulationId: result.regulationId,
          title: title,
          chapters: result.chapters,
          clauses: result.clauses,
          chars: content.length
        });

      } catch (error) {
        safeUnlink(tempPath);
        results.failed.push({
          fileName: entry.entryName,
          reason: error.message
        });
      }
    }

    // 清理ZIP文件
    safeUnlink(req.file.path);

    scheduleKnowledgeRetrievalIndexRebuild('batch-zip-import');

    res.json({
      success: true,
      data: results
    });

  } catch (error) {
    console.error('[BatchZip] 批量导入失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. 下载Excel模板
router.get('/template', authenticateToken, (req, res) => {
  try {
    // 创建Excel工作簿
    const wb = xlsx.utils.book_new();

    // 创建示例数据
    const data = [
      ['文件名', '法规名称', '分类', '级别', '生效日期', '备注'],
      ['政府采购法.pdf', '中华人民共和国政府采购法', 'national', '', '2014-08-31', '国家法规无需填写级别'],
      ['采购管理办法.docx', '公司采购管理办法', 'internal', '1', '2024-01-01', '内部法规需填写级别(1-4)'],
      ['', '', '', '', '', '']
    ];

    const ws = xlsx.utils.aoa_to_sheet(data);

    // 设置列宽
    ws['!cols'] = [
      { wch: 25 },
      { wch: 35 },
      { wch: 15 },
      { wch: 10 },
      { wch: 15 },
      { wch: 40 }
    ];

    xlsx.utils.book_append_sheet(wb, ws, '导入模板');

    // 添加说明sheet
    const instructions = [
      ['字段说明'],
      [''],
      ['文件名', '必填，ZIP包中的文件名（含扩展名）'],
      ['支持格式', 'docx、pdf、txt、md；旧版doc请先另存为docx或pdf'],
      ['法规名称', '必填，法规的完整名称'],
      ['分类', '必填，national=国家法规，internal=内部法规'],
      ['级别', '内部法规必填(1-4)，国家法规留空'],
      ['生效日期', '选填，格式：YYYY-MM-DD'],
      ['备注', '选填，仅供参考']
    ];

    const wsInstructions = xlsx.utils.aoa_to_sheet(instructions);
    wsInstructions['!cols'] = [{ wch: 20 }, { wch: 70 }];
    xlsx.utils.book_append_sheet(wb, wsInstructions, '字段说明');

    // 生成buffer
    const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=import-template.xlsx');
    res.send(buffer);

  } catch (error) {
    console.error('[Template] 生成模板失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Excel批量导入
router.post('/batch-excel', authenticateToken, runUpload(uploadExcel.fields([
  { name: 'excel', maxCount: 1 },
  { name: 'zip', maxCount: 1 }
])), async (req, res) => {
  if (!req.files || !req.files.excel || !req.files.zip) {
    return res.status(400).json({ success: false, error: '请同时上传Excel和ZIP文件' });
  }

  const results = {
    success: [],
    failed: [],
    total: 0
  };

  try {
    const excelFile = req.files.excel[0];
    const zipFile = req.files.zip[0];

    // 读取Excel
    const workbook = xlsx.readFile(excelFile.path);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(worksheet);

    // 解压ZIP
    const zip = new AdmZip(zipFile.path);
    const zipEntries = zip.getEntries();

    // 创建文件名映射
    const fileMap = new Map();
    for (const entry of zipEntries) {
      if (!entry.isDirectory) {
        fileMap.set(entry.entryName, entry);
      }
    }

    results.total = data.length;

    const { getPool } = await import('../models/mysqlModel.js');
    const pool = await getPool();

    // 处理每一行
    for (const row of data) {
      const fileName = row['文件名'] || row['filename'];
      const regulationName = row['法规名称'] || row['name'];
      const regulationType = row['分类'] || row['type'] || 'national';
      const internalLevel = row['级别'] || row['level'] || null;
      const effectiveDate = row['生效日期'] || row['effective_date'] || null;

      if (!fileName || !regulationName) {
        results.failed.push({
          fileName: fileName || '未知',
          reason: '文件名或法规名称为空'
        });
        continue;
      }

      // 查找ZIP中的文件
      const entry = fileMap.get(fileName);
      if (!entry) {
        results.failed.push({
          fileName: fileName,
          reason: 'ZIP中未找到该文件'
        });
        continue;
      }

      let tempPath = null;
      try {
        const meta = normalizeImportMeta({
          regulation_type: regulationType,
          internal_level: internalLevel
        });
        const ext = path.extname(fileName).toLowerCase();
        if (!ALLOWED_EXTENSIONS.includes(ext)) {
          results.failed.push({
            fileName: fileName,
            reason: '不支持的文件格式'
          });
          continue;
        }

        // 解压到临时文件
        tempPath = path.join(__dirname, '../../uploads', 'batch', `temp_${uuidv4()}${ext}`);
        fs.writeFileSync(tempPath, entry.getData());

        // 提取内容
        const content = await extractFileContent(tempPath, ext);

        const result = await persistRegulationToKnowledgeBase(pool, {
          content,
          fileName,
          title: regulationName,
          regulationType: meta.regulationType,
          internalLevel: meta.internalLevel,
          category: meta.category,
          effectiveDate: effectiveDate || null,
          importSessionPrefix: 'excel-batch',
          logPrefix: 'BatchExcel'
        });

        // 清理临时文件
        safeUnlink(tempPath);

        results.success.push({
          fileName: fileName,
          regulationId: result.regulationId,
          title: regulationName,
          chapters: result.chapters,
          clauses: result.clauses,
          chars: content.length
        });

      } catch (error) {
        safeUnlink(tempPath);
        results.failed.push({
          fileName: fileName,
          reason: error.message
        });
      }
    }

    // 清理上传的文件
    safeUnlink(excelFile.path);
    safeUnlink(zipFile.path);

    scheduleKnowledgeRetrievalIndexRebuild('batch-excel-import');

    res.json({
      success: true,
      data: results
    });

  } catch (error) {
    console.error('[BatchExcel] 批量导入失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
