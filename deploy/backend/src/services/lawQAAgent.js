/**
 * 法规问答智能体（重构版）
 * 
 * 改造内容：
 * 1. 检索方式：SQL LIKE + 关键词计数 → BM25 全文检索
 * 2. 检索粒度：按"章节片段"检索 → 按"条款"级别精确检索
 * 3. 上下文：截断的法规片段 → 完整的条款原文
 * 4. 模型：qwen2.5:7b → qwen3.6:27b（更大上下文窗口）
 * 
 * 调用链路：
 * 用户提问 → BM25 检索条款 → 向量重排序（可选）→ 完整条款上下文 → LLM 生成回答
 */

import { getPool } from '../models/mysqlModel.js';
import BM25Retriever from './bm25Retriever.js';

// ========== BM25 检索器（内存级缓存，按需刷新） ==========

let bm25Instance = null;
let bm25LastRefresh = 0;
const BM25_REFRESH_INTERVAL = 5 * 60 * 1000; // 5 分钟刷新一次索引

/**
 * 从数据库加载所有条款并构建 BM25 索引
 */
async function refreshBM25Index() {
  const pool = await getPool();
  
  // 查询所有已拆分的条款，按 clause_number 排序
  const [clauses] = await pool.execute(
    `SELECT r.id, r.title, r.content, r.clause_number, r.chapter, r.parent_regulation_id,
            r.regulation_type, r.internal_level, p.title AS parent_title
     FROM regulations r
     LEFT JOIN regulations p ON r.parent_regulation_id = p.id
     WHERE r.is_clause = TRUE
     ORDER BY r.parent_regulation_id, CAST(r.clause_number AS UNSIGNED)`
  );
  
  if (clauses.length === 0) {
    console.warn('[Agent] 未找到已拆分的条款数据。请先运行迁移脚本或重新导入法规。');
    return null;
  }
  
  // 构建 BM25 文档列表
  const docs = clauses.map(c => ({
    id: c.id,
    text: c.content,
    metadata: {
      title: c.title,
      clauseNumber: c.clause_number,
      chapter: c.chapter || '',
      parentTitle: c.parent_title || '',
      parentId: c.parent_regulation_id,
      regulationType: c.regulation_type,
      internalLevel: c.internal_level
    }
  }));
  
  // 构建索引
  const bm25 = new BM25Retriever();
  bm25.buildIndex(docs);
  
  bm25Instance = bm25;
  bm25LastRefresh = Date.now();
  
  console.log(`[Agent] BM25 索引已刷新: ${clauses.length} 条条款`);
  return bm25;
}

/**
 * 获取 BM25 检索器（自动缓存）
 */
async function getBM25() {
  if (!bm25Instance || Date.now() - bm25LastRefresh > BM25_REFRESH_INTERVAL) {
    return await refreshBM25Index();
  }
  return bm25Instance;
}

// ========== 问题预处理 ==========

/**
 * 问题清洗：去除标点、特殊字符，保留中文和英文
 */
/**
 * 中文停用词列表（高频但对检索无意义的词）
 */
const STOP_WORDS = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一',
  '一个', '上', '也', '很', '到', '说', '要', '去', '你', '会', '着',
  '没有', '看', '好', '自己', '这', '他', '她', '它', '们', '那', '些',
  '什么', '怎么', '如何', '哪个', '哪些', '谁', '为什么', '哪',
  '能', '可以', '应该', '需要', '可能', '已经', '还', '做', '让',
  '把', '被', '将', '从', '对', '与', '以', '为', '或', '但', '因为',
  '所以', '如果', '虽然', '然后', '而且', '但是', '不过', '这个',
  '那个', '这些', '那些', '之', '中', '等', '及', '其', '于', '比',
  '向', '由', '按', '按照', '通过', '用', '把', '给', '让', '叫',
  '请', '请问', '想', '知道', '请问一下', '麻烦', '帮忙', '帮',
  '问', '一下', '想了解', '了解', '请问一下'
]);

function cleanQuestion(question) {
  if (!question) return '';
  return question
    .replace(/[^\u4e00-\u5fa5a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function removeStopWords(text) {
  return text.split(/\s+/).filter(w => w.length > 1 && !STOP_WORDS.has(w)).join(' ');
}

/**
 * 问题扩展：对常见法律术语进行同义扩展，提高召回率
 * 避免过度扩展导致检索精度下降
 */
/**
 * 用大模型分析用户问题 → 生成精准的采购垂域检索关键词
 * 替代原来简单的词表扩展方式
 */
async function analyzeQuestionWithLLM(question) {
  const startTime = Date.now();
  console.log('[Agent] LLM 分析问题:', question);

  const prompt = `你是一个政府采购法规检索关键词生成器。请直接输出5-8个与以下问题最相关的法规检索关键词。

用户问题：${question}

要求：
- 关键词必须是法规条款原文中可能出现的专业词汇（如"采购方式""公开招标数额标准""分散采购限额""货物采购""政府采购法""批量集中采购""协议供货""竞争性谈判""询价""采购限额标准""评标"等）
- 输出一行，用空格分隔关键词
- 不要输出任何其他内容
- 禁止任何内部思考，禁止输出标签，直接给出简短最终答案，不要推理步骤。`;

  try {
    const result = await callOllama(prompt, 4096);
    
    // 提取关键词行（最后一行或包含关键词的行）
    const lines = result.split('\n').filter(l => l.trim());
    let keywordLine = '';
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (/[\u4e00-\u9fa5]/.test(line) && line.length < 100 && line.length > 5) {
        keywordLine = line;
        break;
      }
    }
    
    // 提取所有中文词和英文词
    const words = (keywordLine || result)
      .replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(w => w.length >= 2);

    // 优先用含中文的词，如果全是英文则忽略（模型进入了英文思考模式）
    const chineseWords = words.filter(w => /[\u4e00-\u9fa5]/.test(w));
    let keywords;
    if (chineseWords.length > 0) {
      keywords = chineseWords.slice(0, 10).join(' ');
    } else {
      // 全英文 → 检索会失效，回退到原始问题
      console.log('[Agent] 关键词提取结果全为英文，回退到原始问题');
      keywords = question;
    }

    console.log(`[Agent] LLM 生成关键词 (${(Date.now()-startTime)/1000}s):`, keywords);
    return keywords || question;
  } catch (e) {
    console.warn('[Agent] LLM 分析问题失败，使用原始问题检索:', e.message);
    return question;
  }
}

/**
 * 用大模型验证检索结果是否与用户问题相关
 * 如果不相关，给出改进后的检索关键词
 */
async function verifyRelevanceWithLLM(question, results, topN = 5) {
  if (!results || results.length === 0) {
    return { relevant: false, suggestedQuery: question, reason: '无检索结果' };
  }

  const summaries = results.slice(0, topN).map((r, i) => {
    const text = r.doc.text.substring(0, 250);
    return `[${i + 1}] ${text}`;
  }).join('\n---\n');

  const prompt = `你是一个政府采购法规检索质量审核专家。禁止任何内部思考，禁止输出标签，直接给出简短最终答案，不要推理步骤。

【用户问题】${question}

【当前检索到的条款摘要】
${summaries}

判断这些条款是否与用户的采购问题直接相关（涉及采购方式、限额标准、采购程序、采购方法等政府采购核心内容）。

如果相关，请只回复一行：相关
如果不相关，请只回复一行：不相关 | 建议检索关键词：xxx xxx xxx

注意：只输出一行，不要多余的解释。`;

  try {
    const result = await callOllama(prompt, 4096);
    const trimmed = result.trim();
    console.log('[Agent] 相关性验证:', trimmed.substring(0, 500));

    if (/相关/.test(trimmed) && !/不相关/.test(trimmed)) {
      return { relevant: true, suggestedQuery: null, reason: '' };
    }

    // 从 thinking 字段取关键词时可能混入 JSON 引号，且英文思考时不产生有效关键词
    const match = trimmed.match(/建议检索关键词[：:]\s*(.+)/);
    let suggestedQuery = match ? match[1].trim().replace(/["'」」」」]+/g, '') : '';
    // 只有建议关键词含中文时才使用，否则回退原始问题
    if (!suggestedQuery || !/[\u4e00-\u9fa5]/.test(suggestedQuery)) {
      suggestedQuery = question;
    }
    console.log('[Agent] 建议新关键词:', suggestedQuery);
    return { relevant: false, suggestedQuery, reason: trimmed.substring(0, 100) };
  } catch (e) {
    console.warn('[Agent] 相关性验证失败，默认接受结果:', e.message);
    return { relevant: true, suggestedQuery: null, reason: '' };
  }
}

// ========== 向量重排序（可选） ==========

/**
 * 用向量相似度对 BM25 结果重排序
 * 如果 embedding 服务不可用则跳过
 */
async function rerankWithVector(query, bm25Results, topN = 5) {
  if (!bm25Results || bm25Results.length === 0) return [];

  if (process.env.ENABLE_VECTOR_RERANK !== 'true') {
    return bm25Results.slice(0, topN);
  }
  
  // BM25 原始得分 * 0.6 + 向量得分 * 0.4 混合
  const hybridResults = [];
  
  try {
    const ragService = (await import('./ragService.js')).default;
    
    if (ragService && ragService.embedText) {
      // 获取查询的向量
      const queryVec = await ragService.embedText(query);
      if (!queryVec || queryVec.length === 0) {
        // 向量化失败，直接返回 BM25 结果
        return bm25Results.slice(0, topN);
      }
      
      // 对每个结果计算向量相似度
      for (const result of bm25Results) {
        let vecScore = 0;
        try {
          const docVec = await ragService.embedText(result.doc.text.substring(0, 500));
          if (docVec && queryVec.length === docVec.length) {
            // 余弦相似度
            const dotProduct = queryVec.reduce((sum, v, i) => sum + v * docVec[i], 0);
            const queryNorm = Math.sqrt(queryVec.reduce((sum, v) => sum + v * v, 0));
            const docNorm = Math.sqrt(docVec.reduce((sum, v) => sum + v * v, 0));
            if (queryNorm > 0 && docNorm > 0) {
              vecScore = dotProduct / (queryNorm * docNorm);
            }
          }
        } catch (e) {
          // 单个文档向量化失败，跳过
        }
        
        // 混合得分（BM25 分数归一化到 0-1 范围后加权）
        const bm25Norm = Math.min(result.score / (bm25Results[0]?.score || 1), 1);
        const hybridScore = bm25Norm * 0.6 + vecScore * 0.4;
        
        hybridResults.push({
          ...result,
          bm25Score: result.score,
          vecScore: vecScore,
          hybridScore: hybridScore
        });
      }
      
      // 按混合得分排序
      hybridResults.sort((a, b) => b.hybridScore - a.hybridScore);
      console.log('[Agent] 向量重排序完成');
      return hybridResults.slice(0, topN);
    }
  } catch (e) {
    console.warn('[Agent] 向量重排序不可用，使用 BM25 结果:', e.message);
  }
  
  // 降级：直接返回 BM25 topN
  return bm25Results.slice(0, topN);
}

// ========== 格式化上下文 ==========

/**
 * 将匹配到的条款格式化为 LLM 可读的上下文
 */
function formatClauseContext(results) {
  if (!results || results.length === 0) return '';
  
  const parts = results.map((r, i) => {
    const doc = r.doc;
    const meta = doc.metadata;
    const sourceRef = meta.parentTitle
      ? `《${meta.parentTitle}》`
      : meta.title || '未知法规';
    
    return `[第${i + 1}条参考]
【法规名称】${sourceRef}
【条文位置】${meta.chapter ? meta.chapter + ' / ' : ''}第${meta.clauseNumber}条
${meta.internalLevel ? `【法规级别】内部${meta.internalLevel}级\n` : ''}
【条文原文】
${doc.text}`;
  });
  
  return parts.join('\n\n---\n\n');
}

// ========== Prompt 构建 ==========

function buildPrompt(question, contextText) {
  return `你是一个精通中国政府采购法律法规的专家助手，名叫"政采通"。禁止任何内部思考，禁止输出标签，直接给出简短最终答案，不要推理步骤。

## 核心要求

请基于以下提供的【法规条款原文】回答用户的问题。

### 回答规则：
1. **精确引用**：引用时标注【法规名称 第X条】，如《政府采购法 第22条》
2. **忠于原文**：只基于提供的条款原文回答，不编造、不推测
3. **诚实回应**：如果提供的条款原文不足以完整回答问题，明确指出哪些部分有依据、哪些部分缺乏依据
4. **多源整合**：如果多条条款相关，分别引用并说明它们之间的关系
5. **专业严谨**：使用规范的法规用语，避免口语化表达

### 输出要求：
- **绝对不要输出任何思考过程、推理步骤或内部对话**
- **直接给出【直接回答】【法律依据】【补充说明】三个部分**
- 回答应简洁、直接、每一条都基于条款原文

---

【用户问题】
${question}

【相关法规条款原文】
${contextText || '（未找到直接相关的条款）'}

---

请直接回答（不要思考过程）：`;
}

// ========== 结构化 Fallback 回答 ==========

/**
 * 当 LLM 不可用时，基于检索到的条款生成结构化回答
 */
function generateFallbackAnswer(results, question) {
  // 提取法规名称集合（去重）
  const lawNames = [...new Set(results.map(r => r.doc.metadata.parentTitle || r.doc.metadata.title))];
  
  let answer = `## 关于"${question}"\n\n`;
  answer += `根据已检索到的 **${results.length} 条**相关法规条款，以下是与您的问题最相关的内容：\n\n`;
  
  for (const r of results) {
    const meta = r.doc.metadata;
    const sourceName = meta.parentTitle || meta.title || '未知法规';
    const relevance = r.hybridScore ? (r.hybridScore * 100).toFixed(0) : '—';
    
    answer += `> **【${sourceName}】第${meta.clauseNumber}条**`;
    if (meta.chapter) answer += `（${meta.chapter}）`;
    answer += `  相关度：${relevance}%\n\n`;
    
    // 展示条文核心内容（取前 150 字）
    const excerpt = r.doc.text.length > 150 ? r.doc.text.substring(0, 150) + '…' : r.doc.text;
    answer += `${excerpt}\n\n---\n\n`;
  }
  
  answer += `> 📖 涉及法规：${lawNames.join('、')}\n\n`;
  answer += `> ⚠️ **提示**：AI 分析服务暂时不可用，以上为条款原文摘要。您可以根据上述条款进一步提问，`;
  answer += `系统将在 AI 恢复后提供深度分析。`;
  
  return answer;
}

// ========== Ollama 调用 ==========

async function listOllamaModels() {
  try {
    const apiUrl = process.env.LLM_API_URL || 'http://localhost:11434';
    const response = await fetch(`${apiUrl}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return [];
    const data = await response.json();
    return (data.models || []).map(m => m.name);
  } catch { return []; }
}

/**
 * 自动选择可用模型（按优先级）
 */
async function resolveModel() {
  const apiUrl = process.env.LLM_API_URL || 'http://localhost:11434';
  const configuredModel = process.env.LLM_MODEL || 'qwen3.6:27b';
  const available = await listOllamaModels();
  
  if (available.length === 0) return configuredModel;
  if (available.includes(configuredModel)) return configuredModel;
  
  const priority = [
    configuredModel,
    'qwen2.5:7b',
    'qwen2.5:3b',
    'llama3.2:3b',
    'deepseek-r1:7b',
    'qwen2.5:1.5b'
  ];
  
  console.warn(`[Agent] ${configuredModel} 不可用，可用模型:`, available.join(', '));
  for (const p of priority) {
    if (available.includes(p)) {
      console.log(`[Agent] 自动选择模型: ${p}`);
      return p;
    }
  }
  const fallback = available[0];
  console.log(`[Agent] 自动选择模型: ${fallback}`);
  return fallback;
}

/**
 * 剥离 Qwen3 think 块：<|im_start|>think ... <|im_end|>
 * 模型输出可能包含 think 部分，只保留 answer 部分
 */
function stripThinkingSection(text) {
  if (!text) return '';
  // 移除 <|im_start|>think ... <|im_end|> 块（包含标记本身）
  return text.replace(/<\|im_start\|>think[\s\S]*?<\|im_end\|>/g, '').trim();
}

/**
 * 非流式调用（fallback 使用）
 * 彻底去掉超时限制
 */
async function callOllama(prompt, contextSize = 32768) {
  const apiUrl = process.env.LLM_API_URL || 'http://localhost:11434';
  const model = await resolveModel();
  
  const response = await fetch(`${apiUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: '禁止任何内部思考，禁止输出标签，直接给出简短最终答案，不要推理步骤。' },
        { role: 'user', content: prompt }
      ],
      options: {
        temperature: 0.01,       // 极低温度 → 抑制思考波动
        num_ctx: contextSize,
        num_predict: 1024,
        // 注意：不要用 stop 拦截 <|im_start|>，这是 Qwen3 的正常格式标记
        // 拦截它会导致模型生成失败（内容为空）
      },
      stream: false
    }),
    signal: AbortSignal.timeout(120000)  // 2分钟超时，大文档需要更长处理时间
  });
  
  if (!response.ok) {
    throw new Error(`Ollama API 返回错误: ${response.status} ${response.statusText}`);
  }
  
  const data = await response.json();
  
  let rawContent = data.message?.content || '';

  // Qwen3.5 把思考过程放在 thinking 字段
  if (!rawContent) {
    rawContent = data.message?.thinking || '';
  }

  // 某些版本 Qwen3 用 reasoning 字段
  if (!rawContent) {
    rawContent = data.message?.reasoning || '';
  }
  
  // 剥离 think 标记块，只保留实际回答
  const cleanContent = stripThinkingSection(rawContent);

  // 调试：看原始响应
  if (!rawContent) {
    console.log('[callOllama] rawContent 为空, 完整 data:', JSON.stringify(data).substring(0, 500));
  }
  if (rawContent && !cleanContent) {
    console.log('[callOllama] 剥光后为空, rawContent 前 300 字:', rawContent.substring(0, 300));
  }

  // 如果剥离后为空（模型输出全在 think 块里），返回原始内容兜底
  return cleanContent || rawContent || '';
}

/**
 * 流式调用 Ollama — async generator，逐个 token 产出
 * 彻底去掉超时限制
 */
async function* callOllamaStream(prompt, contextSize = 32768) {
  const apiUrl = process.env.LLM_API_URL || 'http://localhost:11434';
  const model = await resolveModel();
  
  const response = await fetch(`${apiUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: '禁止任何内部思考，禁止输出标签，直接给出简短最终答案，不要推理步骤。' },
        { role: 'user', content: prompt }
      ],
      options: {
        temperature: 0.01,       // 极低温度 → 抑制思考波动
        num_ctx: contextSize,
        num_predict: 4096,       // 足够输出完整回答
        // 注意：不要用 stop 拦截 <|im_start|>，这是 Qwen3 的正常格式标记
      },
      stream: true
    })
    // 没有 signal → 没有超时，无限等待
  });
  
  if (!response.ok) {
    throw new Error(`Ollama API 返回错误: ${response.status} ${response.statusText}`);
  }
  
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || ''; // 保留未完成的行
    
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const data = JSON.parse(line);
        if (data.message?.content) {
          yield data.message.content;
        }
      } catch { /* 跳过解析失败的行 */ }
    }
  }
}

// ========== 流式问答主入口 ==========

/**
 * 完整的流式问答管道 — 三阶段智能检索 + LLM 流式输出
 *
 * 阶段 1: LLM 深度分析问题 → 生成采购垂域精准关键词
 * 阶段 2: BM25 检索 + LLM 相关性验证（不相关则修正重试，最多 2 次）
 * 阶段 3: 向量重排序 + LLM 流式回答
 *
 * 产出 SSE 事件对象: { type: 'status'|'clauses'|'token'|'done', ... }
 */
export async function* answerQAStream(question, userContext = {}) {
  console.log('========== [Agent][Stream] Start ==========');

  // ============================================================
  // 阶段 1: LLM 分析问题 → 生成精准检索关键词
  // ============================================================
  yield { type: 'status', message: '正在分析您的采购需求…' };

  const bm25 = await getBM25();
  if (!bm25) {
    yield { type: 'error', message: '法规条款数据尚未初始化，请先运行迁移脚本。' };
    return;
  }

  // 用 LLM 理解问题，生成采购垂域关键词
  const searchQuery = await analyzeQuestionWithLLM(question);
  console.log('[Agent] 最终检索关键词:', searchQuery);

  // ============================================================
  // 阶段 2: BM25 检索 + LLM 相关性验证（可重试 1 次）
  // ============================================================
  yield { type: 'status', message: '正在检索相关法规条款…' };

  let bm25Results = bm25.search(searchQuery, 20);
  console.log(`[BM25] 查询 "${searchQuery}" 返回 ${bm25Results.length} 条结果`);
  if (bm25Results.length > 0) {
    console.log(`[BM25] top1: "${bm25Results[0].doc.text.substring(0, 60)}..." score=${bm25Results[0].score.toFixed(3)}`);
  }

  // 如果未找到结果，尝试用原始问题
  if (bm25Results.length === 0 && searchQuery !== question) {
    console.log('[Agent] 关键词检索无结果，回退到原始问题检索');
    bm25Results = bm25.search(question, 15);
  }

  // LLM 验证检索结果是否与用户问题相关
  // 仅当 BM25 得分较低时执行 LLM 验证（得分高说明检索结果可靠，跳过昂贵的 LLM 调用）
  if (bm25Results.length > 0) {
    const topScore = bm25Results[0].score || 0;
    const needsLLMVerification = topScore < 50;

    if (!needsLLMVerification) {
      console.log(`[Agent] BM25 top1 score=${topScore.toFixed(1)} ≥ 50，跳过 LLM 验证`);
      yield { type: 'status', message: `找到 ${bm25Results.length} 条条款，BM25 置信度较高，直接使用…` };
    } else {
      yield { type: 'status', message: `找到 ${bm25Results.length} 条条款，BM25 得分较低(${topScore.toFixed(1)})，正在验证相关性…` };
      let verification = await verifyRelevanceWithLLM(question, bm25Results);

      if (!verification.relevant && verification.suggestedQuery && verification.suggestedQuery !== searchQuery) {
        console.log('[Agent] 检索结果不相关，使用新关键词重新检索:', verification.suggestedQuery);
        yield { type: 'status', message: '正在调整检索关键词…' };
        bm25Results = bm25.search(verification.suggestedQuery, 20);

        // 再做一次验证
        if (bm25Results.length > 0) {
          verification = await verifyRelevanceWithLLM(question, bm25Results);
          if (!verification.relevant) {
            console.log('[Agent] 二次检索仍不够相关，使用已有结果尽可能回答');
          }
        }
      }
    }
  }

  if (bm25Results.length === 0) {
    yield { type: 'status', message: '未找到直接相关的法规条款，将尝试直接回答…' };
  } else {
    yield { type: 'status', message: `已筛选出 ${bm25Results.length} 条相关条款，正在进行深度分析…` };
  }

  // ============================================================
  // 阶段 3: 向量重排序 + 构建上下文 + 流式回答
  // ============================================================
  const topResults = bm25Results.length > 0
    ? await rerankWithVector(question, bm25Results, 5)
    : [];

  // 提前发送条款引用信息
  if (topResults.length > 0) {
    yield {
      type: 'clauses',
      count: topResults.length,
      clauses: topResults.map(r => ({
        id: r.doc.id,
        title: r.doc.metadata.parentTitle || r.doc.metadata.title,
        clauseNumber: r.doc.metadata.clauseNumber,
        chapter: r.doc.metadata.chapter,
        relevance: r.hybridScore || r.score || 0
      }))
    };
  }

  // 构建 Prompt
  const contextText = formatClauseContext(topResults);
  const prompt = buildPrompt(question, contextText || '（未找到直接相关的条款）');

  // 流式调用 Ollama（无超时）
  yield { type: 'status', message: '正在生成回答…' };

  let answerTokens = [];
  yield { type: 'stream_start' };

  try {
    for await (const token of callOllamaStream(prompt)) {
      answerTokens.push(token);
      yield { type: 'token', content: token };
    }
  } catch (e) {
    console.error('[Agent][Stream] Ollama 流式调用失败:', e.message);

    // fallback: 如果有条款，生成结构化回答
    if (topResults.length > 0) {
      yield { type: 'token', content: '\n\n（AI 分析暂时不可用，以下为条款原文摘要）\n\n' };
      yield { type: 'token', content: generateFallbackAnswer(topResults, question) };
    } else {
      yield { type: 'error', message: `回答生成失败：${e.message}` };
      return;
    }
  }

  // 构建来源
  const sources = topResults.map(r => ({
    id: r.doc.id,
    title: r.doc.metadata.title || '',
    category: r.doc.metadata.parentTitle || r.doc.metadata.title || '',
    relevance: r.hybridScore || r.score || 0,
    source: r.doc.metadata.regulationType || 'national',
    clauseNumber: r.doc.metadata.clauseNumber,
    chapter: r.doc.metadata.chapter
  }));

  yield { type: 'done', sources };
}

// ========== 非流式主入口（兼容旧调用）==========

export async function answerQA(question, userContext = {}) {
  console.log('========== [Agent] Law QA Start ==========');
  console.log('[Agent] Question:', question);
  
  const startTime = Date.now();

  // 1. LLM 分析问题 → 生成精准检索关键词
  const cleaned = cleanQuestion(question);
  const searchQuery = await analyzeQuestionWithLLM(question);
  console.log('[Agent] LLM 分析关键词:', searchQuery);

  // 2. BM25 检索
  const bm25 = await getBM25();
  if (!bm25) {
    return {
      answer: '系统提示：法规条款数据尚未初始化。请先运行 `node backend/scripts/migrate_clauses.mjs` 迁移现有法规数据，或重新导入法规。',
      sources: [],
      meta: { error: 'no_clause_data' }
    };
  }

  let bm25Results = bm25.search(searchQuery, 20);
  console.log(`[Agent] BM25 检索到 ${bm25Results.length} 条相关条款 (查询: ${searchQuery.substring(0, 60)})`);

  // 回退到原始问题
  if (bm25Results.length === 0 && searchQuery !== question) {
    console.log('[Agent] LLM 关键词检索无结果，回退到原始问题');
    bm25Results = bm25.search(question, 15);
  }

  // 3. LLM 相关性验证 + 修正重试
  // BM25 得分 ≥ 50 时检索结果可靠，跳过 LLM 验证
  let finalResults = bm25Results;
  if (finalResults.length > 0) {
    const topScore = finalResults[0].score || 0;
    if (topScore >= 50) {
      console.log(`[Agent] BM25 top1 score=${topScore.toFixed(1)} ≥ 50，跳过 LLM 验证`);
    } else {
      console.log(`[Agent] BM25 top1 score=${topScore.toFixed(1)} < 50，执行 LLM 相关性验证`);
      const verification = await verifyRelevanceWithLLM(question, finalResults);
      if (!verification.relevant && verification.suggestedQuery && verification.suggestedQuery !== searchQuery) {
        console.log('[Agent] 结果不相关，用修正关键词重搜:', verification.suggestedQuery);
        finalResults = bm25.search(verification.suggestedQuery, 20);
      }
    }
  }

  // 4. 向量重排序
  let topResults;
  if (finalResults.length > 0) {
    topResults = await rerankWithVector(question, finalResults, 5);
  } else {
    topResults = [];
  }

  // 5. 构建上下文
  const contextText = formatClauseContext(topResults);

  // 6. 构建 Prompt
  const prompt = buildPrompt(question, contextText || '（未找到直接相关的条款）');

  // 7. 调用 Ollama
  let answer;
  let usedFallback = false;

  try {
    answer = await callOllama(prompt);
  } catch (e) {
    console.error('[Agent] Ollama 调用失败:', e.message);
    usedFallback = true;

    if (topResults.length > 0) {
      answer = generateFallbackAnswer(topResults, question);
    } else {
      answer = `抱歉，暂时无法获取回答。技术提示：${e.message}`;
    }
  }

  // 8. 构建引用来源
  const sources = topResults.map(r => ({
    id: r.doc.id,
    title: r.doc.metadata.title || '',
    category: r.doc.metadata.parentTitle || r.doc.metadata.title || '',
    relevance: r.hybridScore || r.score || 0,
    source: r.doc.metadata.regulationType || 'national',
    clauseNumber: r.doc.metadata.clauseNumber,
    chapter: r.doc.metadata.chapter
  }));

  const elapsed = Date.now() - startTime;
  console.log(`[Agent] 完成，耗时 ${(elapsed / 1000).toFixed(1)}s, 引用 ${sources.length} 条条款`);
  console.log('========== [Agent] Law QA End ==========');

  return {
    answer,
    sources,
    meta: {
      keywords: cleaned.split(/\s+/).filter(Boolean),
      clauseCount: finalResults.length,
      usedFallback,
      elapsedMs: elapsed,
      model: process.env.LLM_MODEL || 'qwen3.6:27b'
    }
  };
}

export { answerQA as lawQAAgent };
export default answerQA;
