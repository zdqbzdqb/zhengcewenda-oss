/**
 * Word文档导入服务
 */
import { getPool } from '../models/mysqlModel.js';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { ragService } from './ragService.js';
import { createRequire } from 'module';
const require2 = createRequire(import.meta.url);
const AdmZip = require2('adm-zip');

import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOAD_DIR = path.join(__dirname, '../../uploads', 'imports');
if (!fs.existsSync(UPLOAD_DIR)) { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); }

// ============================================================
// 第一步：解析Word文档
// ============================================================
export async function parseWordDocument(filePath) {
  console.log('[Import] 开始解析Word文档:', filePath);

  // 用 adm-zip 读 docx XML
  try {
    const zip = new AdmZip(filePath);
    const docEntry = zip.getEntry('word/document.xml');
    if (docEntry) {
      const documentXml = docEntry.getData().toString('utf8');
      const { paragraphs, headings, tables } = parseDocxXml(documentXml);
      const fullText = paragraphs.map(p => p.text).filter(t => t.length > 0).join('\n');
      const tablesText = tables.map(t => t.data.map(row => row.join(' | ')).join('\n')).join('\n');
      const fullTextWithTables = tablesText ? fullText + '\n\n[表格内容]\n' + tablesText : fullText;
      console.log('[Import] 解析完成：' + paragraphs.length + '个段落，' + headings.length + '个标题，' + tables.length + '个表格');
      return {
        fullText: fullTextWithTables,
        htmlContent: '',
        paragraphs,
        headings,
        tables,
        totalChars: fullTextWithTables.length,
        pageEstimate: Math.ceil(fullTextWithTables.length / 600)
      };
    }
  } catch (e) {
    console.log('[Import] adm-zip 解析失败:', e.message);
  }

  return {
    fullText: '',
    htmlContent: '',
    paragraphs: [],
    headings: [],
    tables: [],
    totalChars: 0,
    pageEstimate: 0
  };
}

function parseDocxXml(documentXml) {
  const { DOMParser } = require2('@xmldom/xmldom');
  const parser = new DOMParser();
  const doc = parser.parseFromString(documentXml, 'text/xml');

  const paragraphs = [];
  const headings = [];
  const tables = [];

  const body = doc.getElementsByTagName('w:body')[0];
  if (!body) return { paragraphs, headings, tables };

  for (const child of Array.from(body.childNodes)) {
    const tag = child.tagName || '';

    if (tag === 'w:p') {
      const text = getXmlText(child);
      if (!text.trim()) continue;

      // 提取段落样式
      const pStyle = child.getElementsByTagName('w:pStyle')[0];
      const styleName = pStyle?.getAttribute('w:val') || 'Normal';
      const isHeading = styleName.startsWith('Heading');
      let headingLevel = 0;
      if (isHeading) {
        const match = styleName.match(/Heading\s*(\d+)/i);
        headingLevel = match ? parseInt(match[1]) : 1;
      }

      // 提取字体和字号（从 w:rFonts 和 w:sz）
      const runElements = child.getElementsByTagName('w:r');
      let fontName = '';
      let fontSize = 0; // 字号（磅）
      let fontSizeHps = 0; // hps（半磅），Word内部单位
      for (const run of Array.from(runElements)) {
        const rFonts = run.getElementsByTagName('w:rFonts')[0];
        if (rFonts) {
          fontName = rFonts.getAttribute('w:eastAsia') || rFonts.getAttribute('w:ascii') || fontName;
        }
        const sz = run.getElementsByTagName('w:sz')[0];
        if (sz) {
          fontSizeHps = parseInt(sz.getAttribute('w:val') || '0');
          fontSize = Math.round(fontSizeHps / 2);
        }
        if (fontName && fontSizeHps) break; // 两个都拿到了就停
      }

      const info = {
        index: paragraphs.length,
        text: text.trim(),
        style: styleName,
        is_heading: isHeading,
        heading_level: headingLevel,
        font: fontName,       // 字体名，如"方正小标宋简体"
        fontSize,             // 字号（磅），如 22
        fontSizeHps           // 字号（半磅），如 44
      };
      paragraphs.push(info);
      if (isHeading) headings.push(info);
    } else if (tag === 'w:tbl') {
      const rows = child.getElementsByTagName('w:tr');
      const tableData = [];
      for (const row of Array.from(rows)) {
        const cells = row.getElementsByTagName('w:tc');
        const rowData = [];
        for (const cell of Array.from(cells)) {
          rowData.push(getXmlText(cell));
        }
        tableData.push(rowData);
      }
      tables.push({ index: paragraphs.length, data: tableData, rows: tableData.length });
    }
  }

  return { paragraphs, headings, tables };
}

function getXmlText(element) {
  const texts = [];
  const textNodes = element.getElementsByTagName('w:t');
  for (const node of Array.from(textNodes)) {
    if (node.textContent) texts.push(node.textContent);
  }
  return texts.join('');
}

// ============================================================
// 第二步：检测文档结构（基于字号+字体+内容综合判断）
//
// 政府法规汇编结构（大结构 vs 文件内小结构）：
//   第X部分：方正小标宋简体 44半磅（初号），level=1
//   第X部分下的大黑体字标题（物资服务采购/工程采购等）：方正小标宋简体 62半磅（小初），level=2
//   括号标题（一）（二）等：华文新魏 26半磅（一号），level=3
//   文件标题（以通知/函/意见等结尾）：方正小标宋简体 36半磅（小二），level=4
//   文件内部小结构：黑体 宋体混用，不进入汇编层级
//
// 状态机逻辑：
//   - 遇到"第X部分"（字号>=40）：进入汇编part模式，parent=part，level=2
//   - 处于part内，遇到大黑体字标题（字号28-35）：parent=part，level=2（big chapter），bigChapter=true
//   - 处于bigChapter内，遇到括号标题（字号24-28）：parent=bigChapter，level=3，bigChapter内文件都是level=3
//   - 处于bigChapter内，遇到文件标题（字号<=22）：parent=bigChapter，level=3（文件不是level4）
//   - part内（非bigChapter），遇到文件标题：parent=part，level=2
//   - 不在任何part内，遇到任何：忽略
// ============================================================

// 字号常量（半磅单位）
const FONT_SIZE = {
  WUHAO: 21,      // 五号 10.5pt
  XIAOSI: 24,     // 小四 12pt
  SIHAO: 28,      // 四号 14pt
  XIAOSAN: 30,    // 小三 15pt
  SANHAO: 32,     // 三号 16pt
  XIAOER: 36,     // 小二 18pt
  ERHAO: 44,      // 二号 22pt
  XIAOYI: 48,     // 小一 24pt
  YIHAO: 52,      // 一号 26pt
  XIAOCHU: 62,    // 小初 31pt
  CHUHAO: 84,     // 初号 42pt
  BIAOSONG: 88,   // 方正小标宋简体 大约44（初号）
};

// 文档结构模式（纯内容+字号辅助）
const SECTION_PATTERNS = [
  // 第X部分 — 一级篇（字号大，通常是方正小标宋简体 初号/小初）
  { regex: /^第([一二三四五六七八九十百零〇0-9]+)部分/, level: 1, type: 'part' },
  // 第X条 — 条文级别
  { regex: /^第([一二三四五六七八九十百零〇0-9]+)条/, level: 1, type: 'article' },
  // 第X章 — 一级章节
  { regex: /^第([一二三四五六七八九十百零〇0-9]+)章/, level: 1, type: 'chapter' },
  // X、XXX — 只有在字号>=24（>=小一）时才作为大章节；字号小的是文件内小点
  { regex: /^([一二三四五六七八九十]+)、(.+)/, level: 2, type: 'major' },
  // （一）(二)(三) — 子章节（括号标题）
  { regex: /^[\(（]([一二三四五六七八九十]+)[\)）](.+)/, level: 3, type: 'minor' },
  // 1.2.3. 数字点
  { regex: /^(\d+)[\.、．]([^\s\d][^]{0,60})/, level: 3, type: 'num' },
  // 文件名（以文种结尾）
  { regex: /^.{0,10}(通知|函|意见|规定|办法|细则|决定|条例|准则|规范|方案|制度|标准)$/, level: 3, type: 'document' },
];

// 目录识别关键词
const TOC_KEYWORDS = ['目录', '目 录', 'CONTENTS', 'Table of Contents'];

// 跳过段落（页眉页脚、空白、页码）
const SKIP_PATTERNS = [
  /^[第\s]*页$/, /^[—\-–=]{3,}$/, /^\s*$/, /^[A-Za-z0-9]{1,3}\s*$/
];

// 状态机：追踪当前在汇编的哪一层
// mode: 'idle' | 'inPart'
// bigChapter: 是否处于大黑体字标题（物资服务采购等）之下
function classifyLine(text, fontSizeHps, fontName, mode) {
  if (!text || text.length < 2) return null;
  if (SKIP_PATTERNS.some(p => p.test(text))) return null;

  const sz = fontSizeHps || 0;

  // 先匹配内容正则
  let matched = null;
  let matchedPat = null;
  for (const pat of SECTION_PATTERNS) {
    const m = text.match(pat.regex);
    if (m) { matched = m; matchedPat = pat; break; }
  }
  if (!matched) return null;

  const type = matchedPat.type;
  const title = text.trim();

  // ======== 汇编级大结构 ========
  // "第X部分" — 顶级部分（字号大，通常>=40半磅即>=初号）
  if (type === 'part') {
    return { level: 1, type: 'part', title, parentType: 'root', mode: 'inPart' };
  }

  // ======== 大黑体字标题（第1部分下）：字号28-35半磅（小二~二号之间）========
  // 物资服务采购、工程采购、应急采购等（无"第X"前缀）
  const bigChapterNames = ['物资服务采购', '工程采购', '应急采购', '重大规划任务采购', '网信规划项目采购', '定价采购'];
  if (bigChapterNames.some(n => text === n) && sz >= 28 && sz <= 36) {
    return { level: 2, type: 'bigChapter', title, parentType: 'part', mode: 'bigChapter' };
  }

  // ======== 文件内结构（只在 inPart 模式下处理）========
  if (mode !== 'inPart') return null;

  // 括号标题（一）（二）等：字号24-28半磅（一号~小一）
  // 特征：括号+中文数字，且在part内
  if (type === 'minor' && sz >= 24 && sz <= 30) {
    return { level: 3, type: 'minor', title, parentType: 'bigChapter', mode: 'minorInChapter' };
  }

  // X、XXX 格式：只在字号>=24（>=小一）时作为大章节；字号小的是文件内小点
  if (type === 'major') {
    if (sz >= 24) {
      // 大章节格式
      if (mode === 'bigChapter') {
        return { level: 3, type: 'major', title, parentType: 'bigChapter', mode: 'minorInChapter' };
      }
      return { level: 2, type: 'major', title, parentType: 'part', mode: 'inPart' };
    }
    // 字号<24的是文件内小点，忽略（文件内结构不参与汇编层级）
    return null;
  }

  // 文件标题（以文种结尾）：字号<=22（<=二号）
  if (type === 'document' && sz <= 44) {
    if (mode === 'bigChapter' || mode === 'minorInChapter') {
      return { level: 3, type: 'document', title, parentType: 'bigChapter', mode };
    }
    return { level: 2, type: 'document', title, parentType: 'part', mode: 'inPart' };
  }

  // 文件内 1.2.3. 数字点：字号小，忽略
  if (type === 'num') return null;

  return null;
}

// 尝试从段落中解析目录（目录格式：标题 + 顿号/点号 + 页码）
function tryParseTOC(paragraphs) {
  const tocItems = [];
  let inToc = false;
  let tocEndIdx = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    if (!p.text || p.text.length < 3) continue;
    // 遇到目录关键词，认为目录开始
    if (TOC_KEYWORDS.some(k => p.text.includes(k))) { inToc = true; continue; }
    // 目录结束后（正文出现"第一部分"或"第一章"），停止解析
    if (inToc && /^第[一二三四五六七八九十百]+[部分章节篇]/.test(p.text)) {
      tocEndIdx = i;
      break;
    }
    if (inToc) {
      // 目录行通常包含：标题 + 若干空白 + 页码（数字）
      const m = p.text.match(/^(.{3,30})[\s　]+[\.．、\t]*(\d+)[\s　。]*$/);
      if (m) {
        tocItems.push({ title: m[1].trim(), page: parseInt(m[2]) });
      } else if (!/^\d+$/.test(p.text) && p.text.length > 4) {
        // 没有页码的目录行
        tocItems.push({ title: p.text.trim(), page: null });
      }
    }
  }
  return { tocItems, tocEndIdx };
}

export async function detectDocumentStructure(headings, paragraphs) {
  const rawParagraphs = paragraphs.map(p => p.text || '');

  // 1. 优先从目录解析
  const { tocItems, tocEndIdx } = tryParseTOC(rawParagraphs);
  console.log('[Import] 目录解析：发现' + tocItems.length + '个目录项，正文起始段落:' + tocEndIdx);

  // 2. 用LLM辅助识别层级结构（针对政府法规特殊格式）
  let llmNodes = null;
  try {
    llmNodes = await detectStructureWithLLM(headings, paragraphs);
  } catch (e) {
    console.warn('[Import] LLM结构识别跳过（可能是 Ollama 未启动）:', e.message);
  }

  // 3. 用字号状态机构建章节树
  let nodes = []; // { id, title, level, type, index, startPara, endPara, children, parentId }
  let lastByLevel = {};
  let currentMode = 'idle';  // 'idle' | 'inPart'
  let currentPartNode = null; // 当前所属的 part 节点

  for (let i = tocEndIdx; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    const line = rawParagraphs[i];
    const classified = classifyLine(line, para.fontSizeHps, para.font, currentMode);

    if (classified) {
      const node = {
        id: uuidv4(),
        title: classified.title.substring(0, 200),
        level: classified.level,
        type: classified.type,
        index: i,
        startPara: i,
        endPara: paragraphs.length,
        children: [],
        parentId: null,
        charCount: 0
      };

      // 父子关系（根据 mode 和 level 综合判断）
      if (classified.level === 1) {
        // 顶级部分
        currentMode = 'inPart';
        currentPartNode = node;
        lastByLevel = { 1: node };
        lastByLevel[1] = node;
      } else if (classified.level === 2) {
        // 大黑体字标题（bigChapter）或 part 直接下属文件
        node.parentId = currentPartNode?.id || null;
        if (currentPartNode) currentPartNode.children.push(node);
        lastByLevel = { 1: currentPartNode, 2: node }; // 退出 bigChapter 后重置
      } else if (classified.level === 3) {
        // 括号标题或文件
        node.parentId = lastByLevel[2]?.id || currentPartNode?.id || null;
        if (lastByLevel[2]) lastByLevel[2].children.push(node);
        else if (currentPartNode) currentPartNode.children.push(node);
      }

      // 更新状态机
      if (classified.mode === 'inPart') { currentMode = 'inPart'; }
      if (classified.mode === 'bigChapter') { currentMode = 'bigChapter'; lastByLevel[2] = node; }

      nodes.push(node);
    }
  }

  // 4. 如果正则识别到的节点太少（<5），用LLM结果替代
  if (nodes.length < 5 && llmNodes && llmNodes.length > 0) {
    console.log('[Import] 正则只识别到', nodes.length, '个节点，用LLM识别的', llmNodes.length, '个节点替代');
    nodes = llmNodes.map(n => ({
      id: uuidv4(),
      title: (n.title || '').substring(0, 200),
      level: n.level || 2,
      type: n.type || 'llm',
      index: n.index || 0,
      startPara: n.index || 0,
      endPara: rawParagraphs.length,
      children: [],
      parentId: null,
      charCount: 0
    }));
  }

  // 3. 用 Word 原生标题补充（如果有的话）
  for (const h of headings) {
    if (!nodes.find(n => n.index === h.index)) {
      nodes.push({
        id: uuidv4(),
        title: h.text.trim().substring(0, 200),
        level: h.heading_level || 1,
        type: 'heading',
        index: h.index,
        startPara: h.index,
        endPara: rawParagraphs.length,
        children: [],
        parentId: null,
        charCount: 0
      });
    }
  }

  // 4. 计算每个节点的内容范围
  nodes.sort((a, b) => a.index - b.index);
  for (let i = 0; i < nodes.length; i++) {
    const section = nodes[i];
    const nextSection = nodes[i + 1];
    section.endPara = nextSection ? nextSection.index : rawParagraphs.length;
    for (let j = section.startPara; j < section.endPara && j < rawParagraphs.length; j++) {
      section.charCount += (rawParagraphs[j]?.length || 0);
    }
  }

  // 5. 构建树状结构
  const toc = [];
  for (const node of nodes) {
    if (node.parentId === null) {
      toc.push(node);
    }
  }

  console.log('[Import] 结构检测完成：一级节点' + toc.length + '个，总节点' + nodes.length + '个');

  return {
    toc,
    tocItems,
    summary: {
      totalSections: countSections(toc),
      totalNodes: nodes.length,
      totalChars: rawParagraphs.reduce((s, t) => s + (t.length || 0), 0),
      estimatedChunks: Math.ceil(nodes.length * 0.7) // 估算
    }
  };
}

function countSections(toc) {
  let count = toc.length;
  for (const s of toc) { if (s.children) count += s.children.length; }
  return count;
}

// ============================================================
// 第二步（增强）：用LLM识别文档层级结构
// 针对政府/国企法规的典型格式：第X部分 > 大黑体字标题 > （一）括号标题 > 文件
// ============================================================
export async function detectStructureWithLLM(headings, paragraphs) {
  // 取前200个段落给LLM看结构（前5000字）
  const sampleParagraphs = paragraphs.slice(0, 200);
  const sampleText = sampleParagraphs
    .map((p, i) => {
      if (typeof p === 'object') {
        const sz = p.fontSizeHps ? `【${p.fontSizeHps}半磅】` : '';
        return `[${i}]${sz}${p.text || ''}`;
      }
      return `[${i}]${p || ''}`;
    })
    .filter(t => t.length > 4)
    .slice(0, 150)
    .join('\n');

  const prompt = `你是政府法规文档结构分析专家。请分析以下法规文档的目录和标题层级结构。

【重要】每个段落标注了字号（半磅单位）：
- >=80半磅：初号/方正特号（42pt以上）
- 44-60半磅：小初/一号（22-30pt）— 通常是"第X部分"
- 28-36半磅：小二~二号（14-18pt）— 可能是大黑体字标题（如"物资服务采购"）
- 21-26半磅：三号~四号（10.5-14pt）— 括号标题"（一）"或正文

【你的任务】
从下面的段落列表中，识别出文档的完整层级结构。
特别注意识别以下格式（按优先级从高到低）：
1. "第X部分" — 第1级（顶级部分，字号大）
2. 大黑体字标题（无"第X"前缀，字号中等28-36）— 第2级
   包括：物资服务采购、工程采购、应急采购、重大规划任务采购、网信规划项目采购、定价采购
3. "（一）(二)(三)" 等括号标题（字号21-26）— 第3级
4. 文件名（以"通知/函/意见/规定/办法/细则/决定/条例"结尾）— 叶子节点

【严格约束】
- 只输出汇编的大结构（第1-3级），文件内部的小结构（文件内黑体/正文）不要输出
- 不要猜测，只输出你从段落列表中真实看到的标题
- index必须是该标题在段落列表中的实际行号

段落列表：
${sampleText}

输出JSON数组（不要有任何其他文字）：`;

  try {
    const llmResult = await ragService.callLLM(prompt);
    const text = typeof llmResult === 'string' ? llmResult : (llmResult?.message || '');
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const structure = JSON.parse(jsonMatch[0]);
      console.log('[detectStructureWithLLM] LLM识别到', structure.length, '个层级节点');
      return structure;
    }
    console.warn('[detectStructureWithLLM] LLM返回非JSON:', text.substring(0, 200));
  } catch (e) {
    console.error('[detectStructureWithLLM] LLM识别失败:', e.message);
  }
  return null;
}

// ============================================================
// 第三步：智能分块
// ============================================================
export function smartChunkDocument(toc, paragraphs, tables = [], options = {}) {
  const { maxChars = 2000, overlapChars = 100, minChars = 200 } = options;
  const chunks = [];

  function paraText(p) {
    if (typeof p === 'string') return p.trim();
    return (p?.text || '').trim();
  }

  function buildSectionText(section) {
    const sectionParagraphs = paragraphs.slice(section.startPara, section.endPara);
    const sectionTables = (tables || []).filter(t => t.index >= section.startPara && t.index < section.endPara);
    let textParts = [];
    let paraIdx = section.startPara;
    for (const table of sectionTables) {
      while (paraIdx < table.index && paraIdx < section.endPara) {
        const t = paraText(paragraphs[paraIdx]);
        if (t) textParts.push(t);
        paraIdx++;
      }
      textParts.push(table.data.map(row => row.join(' | ')).join('\n'));
      paraIdx++;
    }
    while (paraIdx < section.endPara) {
      const t = paraText(paragraphs[paraIdx]);
      if (t) textParts.push(t);
      paraIdx++;
    }
    return textParts.join('\n');
  }

  // 兜底：如果 toc 为空，把整篇文档当一个块
  if (!toc || toc.length === 0) {
    // 尝试从 paragraphs 提取文本（paragraphs 可能是数组、对象或 undefined）
    let allText = '';
    if (Array.isArray(paragraphs) && paragraphs.length > 0) {
      allText = paragraphs.map(p => paraText(p)).filter(Boolean).join('\n');
    } else if (paragraphs && typeof paragraphs === 'object') {
      // 如果是伪数组对象（如 {0: 'text', 1: 'text', length: N}）
      allText = Object.values(paragraphs).filter(v => typeof v === 'string' && v.trim()).join('\n');
      if (!allText) {
        allText = Object.values(paragraphs).filter(v => v && typeof v === 'object' && typeof v.text === 'string').map(v => v.text.trim()).filter(Boolean).join('\n');
      }
    }
    // 如果还是空，尝试用 fullText（如果调用方传入了的话）
    if (!allText && paragraphs && paragraphs.fullText) {
      allText = paragraphs.fullText;
    }
    console.log('[Import] 兜底文本长度: ' + allText.length + '，最小要求: ' + minChars);
    if (allText.length > minChars) {
      chunks.push({ id: uuidv4(), title: '全文', context: '全文', content: allText, charCount: allText.length, level: 1, parentId: null, sectionId: null });
    } else if (allText.length > 0) {
      // 文档太短但有内容，也作为一个块
      chunks.push({ id: uuidv4(), title: '全文', context: '全文', content: allText, charCount: allText.length, level: 1, parentId: null, sectionId: null });
    }
    console.log('[Import] 分块完成（兜底整篇）：共 ' + chunks.length + ' 个块');
    return chunks;
  }

  function processSection(section, parentContext = '') {
    const sectionText = buildSectionText(section);
    if (!sectionText || sectionText.length < minChars) return;
    const context = parentContext ? parentContext + ' > ' + section.title : section.title;
    if (sectionText.length <= maxChars) {
      chunks.push({ id: uuidv4(), title: section.title, context, content: sectionText, charCount: sectionText.length, level: section.level, parentId: section.parentId || null, sectionId: section.id });
      return;
    }
    const subChunks = splitByParagraphs(sectionText, maxChars, overlapChars);
    for (let i = 0; i < subChunks.length; i++) {
      const sub = subChunks[i];
      chunks.push({ id: uuidv4(), title: i === 0 ? section.title : section.title + '（续' + (i + 1) + '）', context, content: sub.text, charCount: sub.text.length, level: section.level, parentId: section.parentId || null, sectionId: section.id, chunkIndex: i, totalChunks: subChunks.length });
    }
    if (section.children) { for (const child of section.children) { processSection(child, context); } }
  }

  for (const section of toc) { processSection(section); }
  console.log('[Import] 分块完成：共 ' + chunks.length + ' 个块');
  return chunks;
}

function splitByParagraphs(text, maxChars, overlapChars) {
  const paras = text.split(/\n+/);
  const result = [];
  let current = '';
  let currentLen = 0;
  for (const para of paras) {
    const paraLen = para.length;
    if (paraLen > maxChars) {
      if (current) { result.push({ text: current.trim() }); current = ''; currentLen = 0; }
      result.push({ text: para.substring(0, maxChars) });
      continue;
    }
    if (currentLen + paraLen + 1 > maxChars) {
      result.push({ text: current.trim() });
      current = current.slice(-overlapChars) + '\n' + para;
      currentLen = current.length;
    } else {
      current += (current ? '\n' : '') + para;
      currentLen += paraLen + 1;
    }
  }
  if (current && current.trim()) result.push({ text: current.trim() });
  return result;
}

// ============================================================
// 第四步：LLM结构化处理
// ============================================================
export async function processChunksWithLLM(chunks, options = {}) {
  if (!chunks || !chunks.length) {
    console.error('[Import] processChunksWithLLM: chunks 为空或 undefined');
    throw new Error('chunks 不能为空');
  }
  const { batchSize = 10, onProgress, existingResults = [] } = options;
  const results = [...existingResults];
  let processed = existingResults.length;

  for (let i = existingResults.length; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize);
    console.log('[Import] 处理批次 ' + (Math.floor(i / batchSize) + 1) + '/' + Math.ceil(chunks.length / batchSize) + '，共' + batch.length + '个块');
    
    // 串行处理，避免同时发多个请求压爆Ollama
    const batchResults = [];
    for (let j = 0; j < batch.length; j++) {
      const result = await processSingleChunk(batch[j]);
      batchResults.push(result);
      if (onProgress) {
        await onProgress({ processed: processed + j + 1, total: chunks.length, percent: Math.round(((processed + j + 1) / chunks.length) * 100) });
      }
    }
    
    results.push(...batchResults);
    processed += batch.length;
    console.log('[Import] 批次处理完成，准备更新进度:', processed, '/', chunks.length);
    // 批次间增加休息，给Ollama喘息时间
    if (i + batchSize < chunks.length) { await sleep(2000); }
  }
  return results;
}

/**
 * 从 LLM 返回文本中提取 JSON（兼容 markdown 代码块和多余文字）
 * @param {string} text - LLM 原始返回
 * @returns {object|null}
 */
function extractJSON(text) {
  if (!text || typeof text !== 'string') return null;
  // 去掉 markdown code fence
  let cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  // 尝试直接解析
  try { return JSON.parse(cleaned); } catch (_) {}
  // 找第一个 { 到最后一个 }
  const open = cleaned.indexOf('{');
  const close = cleaned.lastIndexOf('}');
  if (open !== -1 && close !== -1 && close > open) {
    try { return JSON.parse(cleaned.substring(open, close + 1)); } catch (_) {}
  }
  return null;
}

async function processSingleChunk(chunk) {
  const prompt = '你是政府采购法规专家。请从以下法规文稿片段中提取结构化信息。\n\n文稿标题：' + chunk.title + '\n文稿内容：\n' + chunk.content.substring(0, 1800) + '\n\n请输出JSON：{"refined_title":"精炼标题15字内","category_tags":["类别1"],"keywords":["关键词1"]}';
  try {
    const llmResult = await ragService.callLLM(prompt);
    const text = typeof llmResult === 'string' ? llmResult : (llmResult?.message || '');
    const parsed = extractJSON(text);
    if (parsed && parsed.refined_title) {
      return { ...chunk, refined_title: (parsed.refined_title || '').substring(0, 30), category_tags: Array.isArray(parsed.category_tags) ? parsed.category_tags : [], keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [], llm_success: true };
    }
  } catch (e) { console.error('[Import] LLM处理块' + chunk.id + '失败:', e.message); }
  return { ...chunk, refined_title: chunk.title.substring(0, 15), category_tags: extractBasicTags(chunk.title), keywords: [], llm_success: false };
}

function extractBasicTags(title) {
  const tags = [];
  const kwMap = { '物资': '物资采购', '服务': '服务采购', '工程': '工程采购', '采购': '采购管理', '合同': '合同管理', '招标': '招标管理' };
  for (const [kw, tag] of Object.entries(kwMap)) { if (title.includes(kw)) tags.push(tag); }
  return [...new Set(tags)].slice(0, 3);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ============================================================
// 第五步：写入数据库
// ============================================================
export async function importToDatabase(processedChunks, options = {}) {
  const pool = await getPool();
  const conn = await pool.getConnection();
  const { onProgress, clearExisting = false, importSession = null, regulationType = 'national', internalLevel = null } = options;
  const sessionId = importSession || uuidv4();
  let imported = 0;
  let failed = 0;

  try {
    await conn.beginTransaction();
    if (clearExisting) {
      await conn.execute('DELETE FROM knowledge_base WHERE 1=1');
      await conn.execute('DELETE FROM regulations');
      console.log('[Import] 已清空旧数据（process_nodes由链路生成步骤单独清空）');
    }

    const treeNodes = new Map();
    console.log('[Import] 开始构建treeNodes，共', processedChunks.length, '个chunk');
    for (let i = 0; i < processedChunks.length; i++) {
      const chunk = processedChunks[i];
      const ctx = chunk.context || chunk.title;
      console.log('[Import] 处理chunk', i, ':', chunk.title, 'ctx:', ctx);
      if (!treeNodes.has(ctx)) {
        treeNodes.set(ctx, { id: uuidv4(), title: (chunk.refined_title || chunk.title).substring(0, 200), context: ctx, level: countLevel(ctx), parent_context: getParentContext(ctx), all_content: [], category_tags: new Set(), keywords: new Set(), char_count: 0, sort_order: i });
      }
      const node = treeNodes.get(ctx);
      node.all_content.push(chunk.content);
      node.char_count += chunk.content.length;
      (chunk.category_tags || []).forEach(t => node.category_tags.add(t));
      (chunk.keywords || []).forEach(k => node.keywords.add(k));
    }
    console.log('[Import] treeNodes构建完成，共', treeNodes.size, '个节点');

    const parentMap = new Map();
    for (const ctx of treeNodes.keys()) {
      const parentCtx = getParentContext(ctx);
      if (parentCtx && treeNodes.has(parentCtx)) { parentMap.set(ctx, parentCtx); }
    }

    for (const [ctx, node] of treeNodes) {
      const fullContent = node.all_content.join('\n\n===== 章节分割 =====\n\n');
      const parentCtx = parentMap.get(ctx);
      const parentId = parentCtx ? treeNodes.get(parentCtx)?.id : null;
      try {
        const regId = uuidv4();
        console.log('[Import] 写入regulations, title:', node.title, 'category:', ctx);
        await conn.execute(
          'INSERT INTO regulations (id, title, content, category, status, source_file, effective_date, regulation_type, internal_level) VALUES (?, ?, ?, ?, ?, ?, CURDATE(), ?, ?)',
          [regId, node.title, fullContent, ctx, 'active', '法规汇编批量导入', regulationType, internalLevel]
        );
        console.log('[Import] 写入knowledge_base, id:', node.id, 'title:', node.title);
        await conn.execute(
          'INSERT INTO knowledge_base (id, question, answer, category, regulation_type, internal_level, keywords, procurement_type, priority_level, parent_id, level, sort_order, import_session, char_count, regulation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, ?, ?, ?, ?, ?, ?, NOW())',
          [node.id, node.title, fullContent, ctx, regulationType, internalLevel, JSON.stringify([...node.keywords].slice(0, 10)), 'all', parentId, node.level, node.sort_order, sessionId, node.char_count, regId]
        );
        imported++;
      } catch (e) { console.error('[Import] 写入失败: ' + node.title, e.message, 'sqlState:', e.sqlState); failed++; }
    }

    await conn.commit();
    console.log('[Import] 数据库写入完成：成功' + imported + '条，失败' + failed + '条');
    return { success: true, imported, failed };
  } catch (e) {
    await conn.rollback();
    console.error('[Import] 数据库写入失败:', e.message);
    throw e;
  } finally { conn.release(); }
}

function countLevel(context) { if (!context) return 0; return (context.match(/>/g) || []).length; }
function getParentContext(context) { if (!context) return null; const parts = context.split(' > ').map(p => p.trim()).filter(Boolean); if (parts.length <= 1) return null; return parts.slice(0, -1).join(' > '); }

// ============================================================
// 任务管理
// ============================================================
export async function createImportTask(taskData, explicitId = null) {
  const pool = await getPool();
  const id = explicitId || uuidv4();
  await pool.execute(
    'INSERT INTO import_tasks (id, file_name, file_size, total_chars, total_chunks, task_status, parsed_structure, chunk_config, regulation_type, internal_level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())',
    [id, taskData.fileName, taskData.fileSize, taskData.totalChars, taskData.totalChunks || 0, 'pending', JSON.stringify(taskData.parsedStructure || {}), JSON.stringify(taskData.chunkConfig || { maxChars: 2000, batchSize: 10 }), taskData.regulationType || 'national', taskData.internalLevel || null]
  );
  return id;
}

export async function updateImportTask(taskId, updates) {
  const pool = await getPool();
  const sets = [];
  const params = [];
  if (updates.status) { sets.push('task_status = ?'); params.push(updates.status); }
  if (updates.processedChunks !== undefined) { sets.push('processed_chunks = ?'); params.push(updates.processedChunks); }
  if (updates.progress !== undefined) { sets.push('progress_percent = ?'); params.push(updates.progress); }
  if (updates.totalChunks !== undefined) { sets.push('total_chunks = ?'); params.push(updates.totalChunks); }
  if (updates.result !== undefined) { sets.push('result_data = ?'); params.push(JSON.stringify(updates.result)); }
  if (updates.error !== undefined) { sets.push('error_message = ?'); params.push(updates.error); }
  if (updates.processedChunksJson !== undefined) { sets.push('processed_chunks_json = ?'); params.push(JSON.stringify(updates.processedChunksJson)); }
  if (updates.flowGenerationProgress !== undefined) { sets.push('flow_generation_progress = ?'); params.push(updates.flowGenerationProgress); }
  if (updates.flowGenerationCurrent !== undefined) { sets.push('flow_generation_current = ?'); params.push(updates.flowGenerationCurrent); }
  if (sets.length === 0) return;
  params.push(taskId);
  try {
    await pool.execute('UPDATE import_tasks SET ' + sets.join(', ') + ', updated_at = NOW() WHERE id = ?', params);
  } catch (err) {
    // 兼容旧数据库（缺少 progress_percent 等列），只记录不中断
    console.warn('[Import] 进度更新跳过（列可能不存在）:', err.message);
  }
}

export async function getImportTasks(status = null) {
  const pool = await getPool();
  let sql = 'SELECT * FROM import_tasks';
  const params = [];
  if (status) {
    sql += ' WHERE task_status = ?';
    params.push(status);
  }
  sql += ' ORDER BY created_at DESC LIMIT 20';
  const [rows] = await pool.execute(sql, params);
  // 解析 JSON 字段
  for (const row of rows) {
    if (row.parsed_structure && typeof row.parsed_structure === 'string') {
      try { row.parsed_structure = JSON.parse(row.parsed_structure); } catch (e) { row.parsed_structure = {}; }
    } else if (!row.parsed_structure) {
      row.parsed_structure = {};
    }
    if (row.chunk_config && typeof row.chunk_config === 'string') {
      try { row.chunk_config = JSON.parse(row.chunk_config); } catch (e) { row.chunk_config = { maxChars: 2000, batchSize: 10 }; }
    }
    if (row.result_data && typeof row.result_data === 'string') {
      try { row.result_data = JSON.parse(row.result_data); } catch (e) { row.result_data = null; }
    }
  }
  return rows;
}
