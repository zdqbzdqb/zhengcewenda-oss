/**
 * 法规条款拆分器
 * 
 * 将法规全文按 "第X条" 拆分为独立条款，保留完整原文和元数据
 */

/**
 * 拆分法规全文为条款列表
 * @param {string} fullContent - 法规全文
 * @param {string} regulationTitle - 法规名称
 * @param {string} regulationId - 法规 ID
 * @returns {Array<{clauseNumber: string, title: string, content: string, chapter: string, fullText: string}>}
 */
export function splitIntoClauses(fullContent, regulationTitle, regulationId) {
  if (!fullContent || !fullContent.trim()) return [];
  
  // 预处理：统一换行符
  let text = fullContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  
  // 尝试多种条款模式
  const clauses = [];
  
  // 模式1: "第X条"（标准格式，支持中文数字和阿拉伯数字）
  // 例如：第一条、第1条、第100条、第1条（一）、第1条(一)
  const clausePattern = /第([一二三四五六七八九十百千万０１２３４５６７８９0-9]+)条/g;
  
  // 找出所有条款位置
  const matches = [];
  let match;
  while ((match = clausePattern.exec(text)) !== null) {
    matches.push({
      number: match[1],
      index: match.index,
      length: match[0].length
    });
  }
  
  // 如果没有找到任何条款，返回空
  if (matches.length === 0) return [];
  
  // 按条款切分全文
  for (let i = 0; i < matches.length; i++) {
    const startIndex = matches[i].index;
    const endIndex = (i + 1 < matches.length) ? matches[i + 1].index : text.length;
    const clauseHeader = matches[i].number;
    
    // 提取条款完整正文
    let clauseFullText = text.slice(startIndex, endIndex).trim();
    
    // 跳过过短的"条款"（可能是误匹配）
    if (clauseFullText.length < 10) continue;
    
    // 尝试提取条目标题（"第一条 总则"中的"总则"部分）
    let clauseTitle = '';
    const firstLine = clauseFullText.split('\n')[0];
    const titleMatch = firstLine.match(/第[^条]+条\s+([^\n]+)/);
    if (titleMatch) {
      clauseTitle = titleMatch[1].trim().substring(0, 50);
    }
    
    // 识别所属章节
    const chapter = findChapter(text, startIndex);
    
    // 提取全文（包含条款标题）
    const cleanContent = clauseFullText.replace(/^第[^条]+条/, '').trim();
    
    clauses.push({
      clauseNumber: normalizeNumber(clauseHeader),
      clauseTitle: clauseTitle,
      content: cleanContent || clauseFullText,
      fullText: clauseFullText,
      chapter: chapter,
      regulationTitle: regulationTitle,
      regulationId: regulationId,
      startPos: startIndex,
      endPos: endIndex,
      charCount: clauseFullText.length
    });
  }
  
  console.log(`[ClauseSplitter] ${regulationTitle}: 拆分为 ${clauses.length} 条`);
  return clauses;
}

/**
 * 查找指定位置所属的章节
 */
function findChapter(fullText, position) {
  // 从开头到当前位置查找最近的章节标题
  const beforeText = fullText.substring(0, position);
  const chapterPattern = /第([一二三四五六七八九十百千万0-9]+)章\s*([^\n]*)/g;
  let match;
  let lastChapter = '';
  while ((match = chapterPattern.exec(beforeText)) !== null) {
    lastChapter = match[0].trim();
  }
  
  // 也检查节
  const sectionPattern = /第([一二三四五六七八九十百千万0-9]+)节\s*([^\n]*)/g;
  let lastSection = '';
  while ((match = sectionPattern.exec(beforeText)) !== null) {
    lastSection = match[0].trim();
  }
  
  const parts = [];
  if (lastChapter) parts.push(lastChapter);
  if (lastSection) parts.push(lastSection);
  
  return parts.join(' / ');
}

/**
 * 将中文数字/全角数字统一转为阿拉伯数字
 */
function normalizeNumber(num) {
  // 如果已经是阿拉伯数字
  if (/^\d+$/.test(num)) return num;
  
  // 全角数字转半角
  const fullwidth = '０１２３４５６７８９';
  const halfwidth = '0123456789';
  let result = '';
  let isFullwidth = false;
  
  for (const ch of num) {
    const idx = fullwidth.indexOf(ch);
    if (idx !== -1) {
      result += halfwidth[idx];
      isFullwidth = true;
    } else {
      result += ch;
    }
  }
  
  if (isFullwidth) return result;
  
  // 中文数字转阿拉伯
  const chnNum = {
    '一': '1', '二': '2', '三': '3', '四': '4', '五': '5',
    '六': '6', '七': '7', '八': '8', '九': '9', '十': '10',
    '百': '100', '千': '1000'
  };
  
  if (chnNum[num]) return chnNum[num];
  
  // 处理 "十X"、"二十"、"二十X" 等组合
  if (num.includes('十')) {
    const parts = num.split('十');
    const tens = parts[0] ? (chnNum[parts[0]] || '1') : '1';
    const ones = parts[1] ? (chnNum[parts[1]] || '0') : '0';
    if (tens === '10' || tens === '1') {
      // 十 → 10, 十一 → 11, 十二 → 12
      return ones === '0' ? '10' : String(10 + parseInt(ones));
    } else {
      // 二十 → 20, 二十一 → 21
      const base = parseInt(tens) * 10;
      return ones === '0' ? String(base) : String(base + parseInt(ones));
    }
  }
  
  // 如果无法转换，返回原值
  return num;
}

export default { splitIntoClauses };
