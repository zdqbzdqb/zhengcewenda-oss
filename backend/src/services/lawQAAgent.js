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

import { randomUUID } from 'crypto';
import { getPool } from '../models/mysqlModel.js';
import BM25Retriever from './bm25Retriever.js';
import { extractQuestionSlots } from './questionSlotExtractor.js';
import { evaluatePolicyRules } from './qaRuleEngine.js';
import { navigatePolicyIndex } from './pageIndexNavigator.js';
import { analyzePolicyIntent } from './policyIntentAnalyzer.js';
import { buildPolicyRetrievalPlan } from './policyRetrievalPlanner.js';
import { findClauseCandidatesByTags } from './policyTagRepository.js';
import { routeQuestion, ROUTES } from './questionRouter.js';
import { enrichWithKnowledgeChunks } from './hybridPolicyRetriever.js';
import {
  buildAnswerValidationPrompt,
  buildEvidencePack,
  buildRerankPrompt,
  parseRerankJson,
  parseValidationJson,
  summarizeEvidencePackForPrompt
} from './answerQualityService.js';
import {
  buildClarifiedQuestion,
  clearConversationState,
  ensureSessionId,
  getConversationSnapshot,
  getConversationState,
  isClarificationResponse,
  saveOpenContextState,
  saveClarificationState
} from './conversationState.js';

const DEFAULT_FINAL_CLAUSE_COUNT = 4;
const DEFAULT_CLAUSE_TEXT_LIMIT = 650;
const DEFAULT_FINAL_CONTEXT_SIZE = 8192;
const DEFAULT_FINAL_NUM_PREDICT = 1600;
const DEFAULT_POLICY_RERANK_POOL_SIZE = 12;
const KNOWLEDGE_PROBE_MIN_SCORE = 8;
const KNOWLEDGE_PROBE_POLICY_TERMS = [
  /\u91c7\u8d2d/,
  /\u62db\u6807/,
  /\u6295\u6807/,
  /\u8bc4\u6807/,
  /\u8bc4\u5ba1/,
  /\u4e2d\u6807/,
  /\u6210\u4ea4/,
  /\u4f9b\u5e94\u5546/,
  /\u5408\u540c/,
  /\u9a8c\u6536/,
  /\u8d28\u7591/,
  /\u6295\u8bc9/,
  /\u8fdd\u89c4/,
  /\u5408\u89c4/,
  /\u98ce\u9669/,
  /\u8ffd\u7f34/,
  /\u4ef7\u683c\u865a\u9ad8/,
  /\u8c03\u67e5\u6838\u5b9e/,
  /\u4f9d\u89c4\u5904\u7406/,
  /\u4ece\u8f7b\u5904\u7406/,
  /\u52a0\u91cd\u5904\u7406/,
  /\u62d2\u4e0d\u7f34\u4ed8/
];
const KNOWLEDGE_PROBE_RISK_TERMS = /\u8fdd\u89c4|\u5408\u89c4|\u98ce\u9669|\u8ffd\u7f34|\u4ef7\u683c\u865a\u9ad8|\u8c03\u67e5\u6838\u5b9e|\u4f9d\u89c4\u5904\u7406|\u4ece\u8f7b|\u52a0\u91cd|\u62d2\u4e0d\u7f34\u4ed8|\u91cd\u5927\u635f\u5931|\u6027\u8d28\u6076\u52a3/;
const REQUIRED_ANSWER_SECTIONS = Object.freeze([
  '【初步判断】',
  '【还需确认】',
  '【适用依据】',
  '【办理建议】',
  '【风险提示】'
]);

function isSimplifiedWeKnoraMode() {
  return process.env.QA_SIMPLIFIED_WEKNORA_MODE !== 'false';
}

function readPositiveIntEnv(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(Math.trunc(value), max));
}

function truncateText(text = '', limit = DEFAULT_CLAUSE_TEXT_LIMIT) {
  const normalized = String(text).replace(/\s+/g, ' ').trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit)}……`;
}

// ========== BM25 检索器（内存级缓存，事件驱动刷新） ==========

let bm25Instance = null;
let bm25LastRefresh = 0;
let isRefreshing = false;
let refreshDebounceTimer = null;
const DEBOUNCE_DELAY = 5000; // 5秒防抖

/**
 * 从数据库加载所有条款并构建 BM25 索引
 */
async function refreshBM25Index() {
  // 防止并发刷新
  if (isRefreshing) {
    console.log('[Agent] BM25 索引正在刷新中，跳过本次请求');
    return bm25Instance;
  }

  isRefreshing = true;

  try {
    const pool = await getPool();

    // 查询所有已拆分的条款，按 clause_number 排序
    // 只检索生效中的法规（status = 'active'）
    const [clauses] = await pool.execute(
      `SELECT r.id, r.title, r.content, r.clause_number, r.chapter, r.parent_regulation_id,
              r.regulation_type, r.internal_level, p.title AS parent_title
       FROM regulations r
       LEFT JOIN regulations p ON r.parent_regulation_id = p.id
       WHERE r.is_clause = TRUE AND r.status = 'active'
       ORDER BY r.parent_regulation_id, CAST(r.clause_number AS UNSIGNED)`
    );

    if (clauses.length === 0) {
      console.warn('[Agent] 未找到已拆分的条款数据。请先运行迁移脚本或重新导入法规。');
      bm25Instance = null;
      bm25LastRefresh = Date.now();
      return null;
    }

    const dedupedClauses = [];
    const seenClauseKeys = new Set();
    for (const clause of clauses) {
      const lawTitle = clause.parent_title || String(clause.title || '').replace(/\s*第[^条]+条.*/, '');
      const contentKey = String(clause.content || '').replace(/\s+/g, '').slice(0, 160);
      const key = `${lawTitle}|${clause.clause_number || ''}|${contentKey}`;
      if (seenClauseKeys.has(key)) continue;
      seenClauseKeys.add(key);
      dedupedClauses.push(clause);
    }

    // 构建 BM25 文档列表
    const docs = dedupedClauses.map(c => ({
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

    console.log(`[Agent] BM25 索引已刷新: ${dedupedClauses.length} 条条款${dedupedClauses.length !== clauses.length ? ` (去重前 ${clauses.length})` : ''}`);
    return bm25;
  } finally {
    isRefreshing = false;
  }
}

/**
 * 防抖刷新索引（避免短时间内多次刷新）
 */
function debouncedRefreshBM25Index() {
  if (refreshDebounceTimer) {
    clearTimeout(refreshDebounceTimer);
  }

  refreshDebounceTimer = setTimeout(async () => {
    try {
      await refreshBM25Index();
    } catch (error) {
      console.error('[Agent] BM25 索引刷新失败:', error);
    }
  }, DEBOUNCE_DELAY);
}

/**
 * 获取 BM25 检索器（按需初始化）
 */
async function getBM25() {
  if (!bm25Instance) {
    try {
      return await refreshBM25Index();
    } catch (error) {
      console.error('[Agent] BM25 索引初始化失败:', error?.message || error);
      return null;
    }
  }
  return bm25Instance;
}

/**
 * 获取 BM25 索引状态
 */
function getBM25IndexStatus() {
  const stats = bm25Instance?.stats() || { docCount: 0, termCount: 0, avgDocLen: 0, initialized: false };

  return {
    documentCount: stats.docCount,
    lastRefreshTime: bm25LastRefresh ? new Date(bm25LastRefresh).toISOString() : null,
    indexSizeBytes: stats.termCount * 100, // 粗略估算
    isReady: stats.initialized
  };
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
function formatClauseContext(results, options = {}) {
  if (!results || results.length === 0) return '';

  const textLimit = readPositiveIntEnv('QA_CLAUSE_TEXT_LIMIT', options.textLimit || DEFAULT_CLAUSE_TEXT_LIMIT, {
    min: 300,
    max: 1200
  });
  
  const parts = results.map((r, i) => {
    const doc = r.doc;
    const meta = doc.metadata;
    const isPolicyWiki = meta.retrievalSource === 'policy_wiki';
    const sourceRef = meta.parentTitle
      ? `《${meta.parentTitle}》`
      : meta.title || '未知法规';
    const relevance = r.hybridScore || r.score || 0;

    if (isPolicyWiki) {
      return `[第${i + 1}条参考]
【知识页】${meta.title || '政策Wiki页面'}
【页面类型】${meta.pageType || 'wiki'}
【页面标识】${meta.pageSlug || doc.id}
【检索得分】${Number(relevance).toFixed(2)}
【结构化内容】
${truncateText(doc.text, textLimit)}`;
    }
    
    return `[第${i + 1}条参考]
【法规名称】${sourceRef}
【条文位置】${meta.chapter ? meta.chapter + ' / ' : ''}第${meta.clauseNumber}条
${meta.internalLevel ? `【法规级别】内部${meta.internalLevel}级\n` : ''}
【检索得分】${Number(relevance).toFixed(2)}
【条文原文】
${truncateText(doc.text, textLimit)}`;
  });
  
  return parts.join('\n\n---\n\n');
}

// ========== Prompt 构建 ==========

function summarizeRuleContext({ slots, ruleResult, navigation } = {}) {
  const payload = {
    slots: {
      intent: slots?.intent || null,
      amount: slots?.amount || null,
      category: slots?.category || null,
      flags: slots?.flags || {},
      missingFields: slots?.missingFields || []
    },
    ruleResult: {
      applicable: Boolean(ruleResult?.applicable),
      confidence: ruleResult?.confidence ?? 0,
      decisionType: ruleResult?.decisionType || 'none',
      conclusion: ruleResult?.conclusion || '',
      recommendedMethod: ruleResult?.recommendedMethod || '',
      conditions: ruleResult?.conditions || [],
      missingFields: ruleResult?.missingFields || [],
      riskWarnings: ruleResult?.riskWarnings || [],
      ruleHits: ruleResult?.ruleHits || []
    },
    navigation: {
      anchors: (navigation?.anchors || []).map(anchor => anchor?.text || anchor).slice(0, 20),
      candidateCount: navigation?.candidateDocIds?.length || 0,
      trace: navigation?.trace || []
    },
    intentAnalysis: {
      intent: slots?.intentAnalysis?.intent || null,
      tags: slots?.intentAnalysis?.tags || []
    },
    retrievalPlan: {
      mustTags: slots?.retrievalPlan?.mustTags || [],
      shouldTags: slots?.retrievalPlan?.shouldTags || [],
      searchQueries: slots?.retrievalPlan?.searchQueries || [],
      tagCandidateCount: slots?.tagCandidates?.candidateDocIds?.length || 0
    }
  };

  return JSON.stringify(payload, null, 2);
}

function collectProbeText(results = []) {
  return results.map((result) => [
    result?.doc?.metadata?.parentTitle,
    result?.doc?.metadata?.title,
    result?.doc?.text
  ].filter(Boolean).join(' ')).join('\n');
}

export function shouldPromoteOffTopicFromKnowledgeProbe(results = []) {
  if (!Array.isArray(results) || results.length === 0) {
    return { promote: false, route: ROUTES.OFF_TOPIC, confidence: 0, matchedTerms: [], topScore: 0 };
  }

  const topScore = Math.max(...results.map((result) => Number(result?.hybridScore || result?.score || 0)));
  const text = collectProbeText(results);
  const matchedTerms = KNOWLEDGE_PROBE_POLICY_TERMS
    .filter((pattern) => pattern.test(text))
    .map((pattern) => pattern.source);
  const promote = matchedTerms.length > 0 && topScore >= KNOWLEDGE_PROBE_MIN_SCORE;

  if (!promote) {
    return { promote: false, route: ROUTES.OFF_TOPIC, confidence: 0, matchedTerms, topScore };
  }

  return {
    promote: true,
    route: KNOWLEDGE_PROBE_RISK_TERMS.test(text) ? ROUTES.RISK_CHECK : ROUTES.POLICY_LOOKUP,
    confidence: Number(Math.min(0.94, 0.68 + matchedTerms.length * 0.03 + Math.min(topScore, 30) / 300).toFixed(2)),
    matchedTerms,
    topScore
  };
}

export function buildKnowledgeProbeRoute(originalRoute = {}, probe = {}) {
  return {
    ...originalRoute,
    domainRelevance: 'procurement_related',
    route: probe.route || ROUTES.POLICY_LOOKUP,
    confidence: Number(Math.max(Number(originalRoute.confidence || 0), Number(probe.confidence || 0.7)).toFixed(2)),
    reason: '\u77e5\u8bc6\u5e93\u7c97\u7b5b\u547d\u4e2d\u76f8\u5173\u653f\u7b56\u5185\u5bb9\uff0c\u5df2\u8f6c\u5165\u653f\u7b56\u68c0\u7d22\u56de\u7b54\u3002',
    clarificationNeeded: false,
    clarificationQuestions: [],
    keywords: [...new Set([...(originalRoute.keywords || []), ...(probe.matchedTerms || []), '\u77e5\u8bc6\u5e93\u7c97\u7b5b'])].slice(0, 12),
    trace: {
      ...(originalRoute.trace || {}),
      knowledgeProbe: {
        promotedFrom: originalRoute.route || ROUTES.OFF_TOPIC,
        topScore: probe.topScore || 0,
        matchedTerms: probe.matchedTerms || []
      }
    }
  };
}

async function probeKnowledgeForOffTopic(question) {
  const bm25 = await getBM25();
  let bm25Results = [];
  if (bm25) {
    bm25Results = bm25.search(question, 8);
  }
  return enrichWithKnowledgeChunks(question, bm25Results, {
    chunkLimit: 12,
    wikiLimit: 8,
    denseLimit: 8,
    graphLimit: 4,
    route: ROUTES.POLICY_LOOKUP,
    enableGraph: false
  });
}

async function analyzePolicyQuestion(question) {
  const slots = extractQuestionSlots(question);
  let questionRoute = routeQuestion(question, slots);

  if (questionRoute.route === ROUTES.OFF_TOPIC) {
    try {
      const probeResults = await probeKnowledgeForOffTopic(question);
      const probe = shouldPromoteOffTopicFromKnowledgeProbe(probeResults);
      if (probe.promote) {
        questionRoute = buildKnowledgeProbeRoute(questionRoute, probe);
        const routedSlots = { ...slots, questionRoute };
        const ruleResult = {
          applicable: true,
          confidence: probe.confidence,
          decisionType: questionRoute.route === ROUTES.RISK_CHECK ? 'risk_check' : 'legal_basis',
          conclusion: questionRoute.reason,
          recommendedMethod: '',
          conditions: [],
          missingFields: [],
          searchAnchors: [
            question,
            ...probe.matchedTerms
          ],
          riskWarnings: [],
          ruleHits: ['knowledge-probe-promoted-off-topic']
        };
        const intentAnalysis = analyzePolicyIntent(question, routedSlots, ruleResult);
        const retrievalPlan = buildPolicyRetrievalPlan(question, routedSlots, ruleResult, intentAnalysis);
        const analysisForClarification = { slots: routedSlots, questionRoute, ruleResult, retrievalPlan, intentAnalysis };
        normalizeClarificationState(question, analysisForClarification);
        if (isSimplifiedWeKnoraMode()) {
          questionRoute.clarificationNeeded = false;
          questionRoute.clarificationQuestions = [];
        }
        const navigation = {
          anchors: [
            { text: question, source: 'knowledge_probe' },
            ...probe.matchedTerms.map((term) => ({ text: term, source: 'knowledge_probe' }))
          ],
          candidateDocIds: [],
          candidateParentIds: [],
          tagCandidates: { candidateDocIds: [], candidateParentIds: [], candidates: [], trace: [] },
          trace: [
            { step: 'question_route', route: { ...questionRoute, route: ROUTES.OFF_TOPIC } },
            { step: 'knowledge_probe', promoted: true, topScore: probe.topScore, matchedTerms: probe.matchedTerms },
            { step: 'retrieval_plan', plan: retrievalPlan }
          ]
        };

        console.log('[Agent] Slot extraction:', JSON.stringify(slots));
        console.log('[Agent] Question route:', JSON.stringify(questionRoute));
        console.log('[Agent] Off-topic promoted by knowledge probe:', JSON.stringify({
          route: questionRoute.route,
          topScore: probe.topScore,
          matchedTerms: probe.matchedTerms.slice(0, 8)
        }));

        return {
          slots: { ...routedSlots, intentAnalysis, retrievalPlan, tagCandidates: navigation.tagCandidates },
          ruleResult,
          navigation,
          intentAnalysis,
          retrievalPlan,
          questionRoute
        };
      }

      console.log('[Agent] Off-topic knowledge probe found no reliable policy evidence:', JSON.stringify({
        topScore: probe.topScore,
        matchedTerms: probe.matchedTerms.slice(0, 8)
      }));
    } catch (error) {
      console.warn('[Agent] Off-topic knowledge probe failed:', error?.message || error);
    }

    const ruleResult = {
      applicable: false,
      confidence: 0,
      decisionType: 'off_topic',
      conclusion: questionRoute.reason,
      recommendedMethod: '',
      conditions: [],
      missingFields: [],
      searchAnchors: [],
      riskWarnings: [],
      ruleHits: ['question-router-off-topic']
    };
    const intentAnalysis = {
      intent: 'off_topic',
      tags: [],
      missingFields: [],
      searchQueries: [],
      confidence: questionRoute.confidence,
      trace: { route: questionRoute }
    };
    const retrievalPlan = {
      mustTags: [],
      shouldTags: [],
      excludeTags: [],
      searchQueries: [],
      missingFields: [],
      trace: { route: questionRoute }
    };
    const navigation = {
      anchors: [],
      candidateDocIds: [],
      candidateParentIds: [],
      tagCandidates: { candidateDocIds: [], candidateParentIds: [], candidates: [], trace: [] },
      trace: [{ step: 'question_route', route: questionRoute }]
    };

    console.log('[Agent] Slot extraction:', JSON.stringify(slots));
    console.log('[Agent] Question route:', JSON.stringify(questionRoute));
    console.log('[Agent] Off-topic question routed without retrieval');

    return { slots: { ...slots, questionRoute }, ruleResult, navigation, intentAnalysis, retrievalPlan, questionRoute };
  }

  const routedSlots = { ...slots, questionRoute };
  const ruleResult = evaluatePolicyRules(question, routedSlots);
  const intentAnalysis = analyzePolicyIntent(question, routedSlots, ruleResult);
  const retrievalPlan = buildPolicyRetrievalPlan(question, routedSlots, ruleResult, intentAnalysis);
  const analysisForClarification = { slots: routedSlots, questionRoute, ruleResult, retrievalPlan, intentAnalysis };
  normalizeClarificationState(question, analysisForClarification);
  if (isSimplifiedWeKnoraMode()) {
    questionRoute.clarificationNeeded = false;
    questionRoute.clarificationQuestions = [];
  }
  let tagCandidates = { candidateDocIds: [], candidateParentIds: [], candidates: [], trace: [] };

  try {
    const pool = await getPool();
    tagCandidates = await findClauseCandidatesByTags(pool, retrievalPlan);
  } catch (error) {
    console.warn('[Agent] Tag candidate lookup failed:', error?.message || error);
    tagCandidates.trace = [{ step: 'error', message: error?.message || String(error) }];
  }

  const navigation = await navigatePolicyIndex(question, slots, ruleResult);

  const mergedNavigation = {
    ...navigation,
    candidateDocIds: [...new Set([...(tagCandidates.candidateDocIds || []), ...(navigation.candidateDocIds || [])])],
    candidateParentIds: [...new Set([...(tagCandidates.candidateParentIds || []), ...(navigation.candidateParentIds || [])])],
    tagCandidates,
    trace: [
      { step: 'retrieval_plan', plan: retrievalPlan },
      { step: 'tag_candidates', count: tagCandidates.candidateDocIds?.length || 0, trace: tagCandidates.trace || [] },
      ...(navigation.trace || [])
    ]
  };

  const enrichedSlots = { ...routedSlots, intentAnalysis, retrievalPlan, tagCandidates };

  console.log('[Agent] Slot extraction:', JSON.stringify(slots));
  console.log('[Agent] Question route:', JSON.stringify(questionRoute));
  console.log('[Agent] Retrieval plan:', JSON.stringify({
    intent: intentAnalysis.intent,
    mustTags: retrievalPlan.mustTags,
    shouldTags: retrievalPlan.shouldTags,
    searchQueries: retrievalPlan.searchQueries?.slice(0, 8)
  }));
  console.log('[Agent] Rule result:', JSON.stringify({
    applicable: ruleResult.applicable,
    decisionType: ruleResult.decisionType,
    confidence: ruleResult.confidence,
    ruleHits: ruleResult.ruleHits,
    missingFields: ruleResult.missingFields
  }));
  console.log('[Agent] PageIndex navigation:', JSON.stringify({
    candidateDocIds: mergedNavigation.candidateDocIds?.length || 0,
    candidateParentIds: mergedNavigation.candidateParentIds?.length || 0,
    tagCandidates: tagCandidates.candidateDocIds?.length || 0,
    anchors: (mergedNavigation.anchors || []).map(anchor => anchor.text || anchor).slice(0, 10)
  }));

  return { slots: { ...enrichedSlots, questionRoute }, ruleResult, navigation: mergedNavigation, intentAnalysis, retrievalPlan, questionRoute };
}

function buildSearchQuery(question, llmQuery, ruleResult, navigation, retrievalPlan = null) {
  const parts = [llmQuery || question];

  if (Array.isArray(ruleResult?.searchAnchors)) {
    parts.push(...ruleResult.searchAnchors);
  }

  if (Array.isArray(navigation?.anchors)) {
    parts.push(...navigation.anchors.map(anchor => anchor?.text || anchor).slice(0, 8));
  }

  if (Array.isArray(retrievalPlan?.searchQueries)) {
    parts.push(...retrievalPlan.searchQueries.slice(0, 8));
  }

  return [...new Set(parts.filter(Boolean))].join(' ');
}

function buildNavigationSearchOptions(navigation) {
  return {
    candidateDocIds: navigation?.candidateDocIds || [],
    candidateParentIds: navigation?.candidateParentIds || []
  };
}

function hasNavigationCandidates(navigation) {
  return Boolean(navigation?.candidateDocIds?.length || navigation?.candidateParentIds?.length);
}

function shouldUseLLMQueryExpansion() {
  return process.env.ENABLE_LLM_QUERY_EXPANSION === 'true';
}

function getRetrievalSourceText(result = {}) {
  const meta = result.doc?.metadata || {};
  return [
    result.retrievalSource,
    ...(result.retrievalSources || []),
    meta.retrievalSource,
    meta.regulationType
  ].filter(Boolean).join(' ');
}

function getStructuredEvidenceBonus(result = {}) {
  const sources = getRetrievalSourceText(result);
  if (/graph_policy_wiki|dense_policy_wiki|policy_wiki/.test(sources)) return 18;
  if (/graph_knowledge_chunks|dense_knowledge_chunks|knowledge_chunks/.test(sources)) return 16;
  if (/internal/.test(sources)) return 8;
  return 0;
}

function getComparableRetrievalScore(result = {}) {
  const hybridScore = Number(result.hybridScore);
  if (Number.isFinite(hybridScore) && hybridScore > 0) {
    return Math.min(hybridScore * 100, 45);
  }

  const rawScore = Number(result.score);
  if (!Number.isFinite(rawScore) || rawScore <= 0) return 0;
  return Math.min(Math.log1p(rawScore) * 8, 40);
}

function rerankWithPolicySignals(results, analysis = {}) {
  if (!Array.isArray(results) || results.length === 0) return [];

  const tagCandidates = analysis?.navigation?.tagCandidates?.candidates || analysis?.slots?.tagCandidates?.candidates || [];
  const tagScoreById = new Map(tagCandidates.map(candidate => [
    String(candidate.id),
    Number(candidate.matchedTags || 0) * 8 + Number(candidate.shouldHits || 0) * 4
  ]));
  const anchors = [
    ...(analysis?.retrievalPlan?.searchQueries || []),
    ...(analysis?.ruleResult?.searchAnchors || [])
  ].filter(Boolean);
  const requiredEvidenceTerms = [
    '集中采购目录',
    '公开招标数额标准',
    '采购限额标准',
    '经费限额',
    '金额达到',
    '100万元',
    '物资、服务采购项目',
    '物资',
    '服务采购项目',
    '通专类别',
    '提报',
    '框架协议',
    '协议供货',
    '电子卖场',
    '非招标采购方式',
    '政府采购实施计划'
  ];
  if (analysis?.questionRoute?.route === ROUTES.SPECIAL_SCENARIO) {
    requiredEvidenceTerms.push(
      '健康等特殊原因',
      '依法补足后继续评标',
      '无法及时补足',
      '停止评标活动',
      '封存所有投标文件',
      '重新组建评标委员会',
      '维护评标秩序',
      '独立评审',
      '客观公正',
      '评标委员会由采购人代表和评审专家组成',
      '成员人数应当为',
      '随机方式抽取评审专家',
      '正常履行职责的身体',
      '评标工作纪律'
    );
  }
  if (analysis?.questionRoute?.route === ROUTES.POLICY_LOOKUP && analysis?.slots?.flags?.urgent) {
    requiredEvidenceTerms.push(
      '应急采购',
      '紧急采购',
      '紧急情况',
      '不可预见',
      '不能满足用户紧急需要',
      '紧急需要',
      '单一来源',
      '竞争性谈判'
    );
  }

  return results
    .map((result, index) => {
      const text = `${result.doc?.metadata?.parentTitle || ''} ${result.doc?.metadata?.title || ''} ${result.doc?.text || ''}`;
      const tagBonus = tagScoreById.get(String(result.doc?.id)) || 0;
      const anchorBonus = anchors.reduce((sum, anchor) => sum + (text.includes(anchor) ? 2 : 0), 0);
      const evidenceBonus = requiredEvidenceTerms.reduce((sum, term) => sum + (text.includes(term) ? 5 : 0), 0);
      const sourceBonus = getStructuredEvidenceBonus(result);
      const comparableScore = getComparableRetrievalScore(result);
      return {
        ...result,
        policySignalScore: tagBonus + anchorBonus + evidenceBonus,
        policyRankScore: comparableScore + tagBonus + anchorBonus + evidenceBonus + sourceBonus,
        originalRank: index
      };
    })
    .sort((a, b) => {
      if (b.policyRankScore !== a.policyRankScore) return b.policyRankScore - a.policyRankScore;
      return a.originalRank - b.originalRank;
    });
}

function buildPrompt(question, contextText, analysis = {}) {
  const { slots, ruleResult, retrievalPlan, questionRoute } = analysis;
  const amount = slots?.amount?.valueYuan
    ? `${slots.amount.valueYuan}元`
    : slots?.amount?.raw || '未识别';
  const missingFields = [
    ...(slots?.missingFields || []),
    ...(ruleResult?.missingFields || [])
  ].filter(Boolean);
  const uniqueMissingFields = [...new Set(missingFields)];
  const ruleHits = (ruleResult?.ruleHits || []).join('、') || '无';
  const searchQueries = (retrievalPlan?.searchQueries || []).slice(0, 8).join('、') || '无';

  return `你是“政采通”，只负责中国政府采购政策问答。请直接输出最终答案，不要输出思考过程、推理过程、内部标签或英文分析。

【用户问题】
${question}

【已识别信息】
- 问题路由：${questionRoute?.route || '未识别'}（${questionRoute?.domainRelevance || 'unknown'}，置信度 ${questionRoute?.confidence ?? 0}）
- 意图：${slots?.intent || '未识别'}
- 采购类别：${slots?.category || '未识别'}
- 标的物性质：${slots?.procurementObject?.objectName || '未识别'}（${slots?.procurementObject?.objectType || 'unknown'} / ${(slots?.procurementObject?.procurementNature || []).join('、') || '未识别'}）
- 预算金额：${amount}
- 特殊标记：${JSON.stringify(slots?.flags || {})}
- 规则命中：${ruleHits}
- 仍需确认：${uniqueMissingFields.length ? uniqueMissingFields.join('、') : '无'}
- 检索锚点：${searchQueries}
- 需要澄清：${questionRoute?.clarificationQuestions?.length ? questionRoute.clarificationQuestions.join('；') : '无'}

【规则初判】
- 是否适用预置规则：${ruleResult?.applicable ? '是' : '否'}
- 判断类型：${ruleResult?.decisionType || '无'}
- 规则置信度：${ruleResult?.confidence ?? 0}
- 规则结论：${ruleResult?.conclusion || '无'}
- 建议方式：${ruleResult?.recommendedMethod || '无'}
- 风险提示：${(ruleResult?.riskWarnings || []).join('、') || '无'}

【法规条款证据】
${contextText || '（未找到直接相关的条款）'}

【回答硬性要求】
1. 只能依据“规则初判”和“法规条款证据”回答，不得编造地方目录、地方限额、公开招标数额标准。
2. 如果地区、集中采购目录归属、当地公开招标数额标准缺失，不得直接断定最终采购方式，只能给“初步判断”和“还需确认”。
3. 引用依据必须写成“《法规名称》第X条：简要说明”，不要大段复制原文。
4. 输出必须只包含以下五个栏目，栏目名必须完全一致：
【初步判断】
【还需确认】
【适用依据】
【办理建议】
【风险提示】
5. 每个栏目控制在 2-4 条以内，总字数尽量控制在 900 字以内。

请按上述五个栏目直接回答：`;
}

// ========== 结构化 Fallback 回答 ==========

/**
 * 当 LLM 不可用时，基于检索到的条款生成结构化回答
 */
function generateFallbackAnswer(results, question) {
  // 提取法规名称集合（去重）
  const lawNames = [...new Set(results.map(r => r.doc.metadata.parentTitle || r.doc.metadata.title))];
  
  let answer = `## 关于"${question}"\n\n`;
  answer += `我先把当前能引用的 **${results.length} 条**法规依据整理出来；如果这些依据还不能直接回答你的场景，我会在结论里说明还缺什么条件。\n\n`;
  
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

function generateOffTopicAnswer(questionRoute) {
  const suggestions = questionRoute?.clarificationQuestions?.length
    ? questionRoute.clarificationQuestions.join('\n')
    : '您可以询问采购方式、采购流程、采购文件、评审专家、合同验收、质疑投诉、应急采购、涉密采购等政府采购相关事项。';

  return `【初步判断】
当前问题暂未识别为政府采购相关事项。

【还需确认】
${suggestions}

【适用依据】
未进入法规检索；请先明确政府采购相关问题或采购场景。

【办理建议】
请补充采购对象、预算金额、单位层级、地区或具体采购阶段后重新提问。

【风险提示】
系统不会对非采购问题套用政府采购法规，避免给出不相关依据。`;
}

function collectEvidenceText(results = []) {
  return results.map((result) => [
    result.doc?.metadata?.parentTitle,
    result.doc?.metadata?.title,
    result.doc?.text
  ].filter(Boolean).join(' ')).join('\n');
}

function hasDirectEvidenceForRoute(analysis = {}, results = []) {
  const route = analysis.questionRoute?.route;
  const text = collectEvidenceText(results);

  if (!route || results.length === 0) return false;
  if (route === ROUTES.SPECIAL_SCENARIO) {
    return /(评标|评审|专家|评标委员会|评审专家|更换|补抽|重新抽取|中止|暂停|回避)/.test(text);
  }
  if (route === ROUTES.POLICY_LOOKUP && analysis.slots?.flags?.urgent) {
    return /(紧急|应急|不可预见|不能满足.*紧急|竞争性谈判|单一来源|询价)/.test(text);
  }

  return true;
}

function hasCompleteAnswerShape(answer) {
  const text = String(answer || '').trim();
  if (text.length < 120) return false;
  return REQUIRED_ANSWER_SECTIONS.every((section) => text.includes(section));
}

function shouldUseLLMEvidenceRerank() {
  return process.env.ENABLE_LLM_EVIDENCE_RERANK !== 'false';
}

function shouldUseAnswerValidation() {
  return process.env.ENABLE_ANSWER_VALIDATION !== 'false';
}

function applyLLMRerankOrder(candidates, parsedRankings, topN) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  if (!Array.isArray(parsedRankings) || parsedRankings.length === 0) return candidates.slice(0, topN);

  const byIndex = new Map(candidates.map((candidate, index) => [index + 1, candidate]));
  const ranked = [];
  const used = new Set();

  for (const item of parsedRankings) {
    const candidate = byIndex.get(item.index);
    if (!candidate || used.has(item.index)) continue;
    used.add(item.index);
    ranked.push({
      ...candidate,
      llmRerankScore: item.score,
      llmRerankReason: item.reason
    });
  }

  for (let index = 1; index <= candidates.length; index += 1) {
    if (!used.has(index)) ranked.push(candidates[index - 1]);
  }

  return ranked.slice(0, topN);
}

async function rerankWithLLMEvidence(query, candidates, analysis = {}, topN = DEFAULT_FINAL_CLAUSE_COUNT) {
  if (!shouldUseLLMEvidenceRerank() || !Array.isArray(candidates) || candidates.length <= 1) {
    return candidates.slice(0, topN);
  }

  const candidateLimit = readPositiveIntEnv('QA_LLM_RERANK_CANDIDATES', Math.max(topN, 12), {
    min: topN,
    max: 30
  });
  const pool = candidates.slice(0, candidateLimit);

  try {
    const prompt = buildRerankPrompt(query, pool, analysis);
    const raw = await callOllama(prompt, 4096);
    const ranked = parseRerankJson(raw, pool.length);
    if (ranked.length === 0) {
      console.warn('[Agent][Quality] LLM evidence rerank returned no usable ranking');
      return candidates.slice(0, topN);
    }

    const rerankedPool = applyLLMRerankOrder(pool, ranked, pool.length);
    const remainder = candidates.slice(candidateLimit);
    console.log('[Agent][Quality] LLM evidence rerank applied:', JSON.stringify(ranked.slice(0, topN)));
    return [...rerankedPool, ...remainder].slice(0, topN);
  } catch (error) {
    console.warn('[Agent][Quality] LLM evidence rerank skipped:', error.message);
    return candidates.slice(0, topN);
  }
}

async function validateAnswerWithLLM(question, answer, evidencePack, analysis = {}) {
  if (!shouldUseAnswerValidation() || !answer || !hasCompleteAnswerShape(answer)) {
    return { answer, changed: false, issues: [] };
  }

  try {
    const prompt = buildAnswerValidationPrompt(question, answer, evidencePack, analysis);
    const raw = await callOllama(prompt, 4096);
    const validation = parseValidationJson(raw);
    if (validation.ok) return { answer, changed: false, issues: validation.issues };

    if (validation.revisedAnswer && hasCompleteAnswerShape(validation.revisedAnswer)) {
      console.log('[Agent][Quality] Answer revised by validation:', JSON.stringify({
        issues: validation.issues
      }));
      return { answer: validation.revisedAnswer, changed: true, issues: validation.issues };
    }

    console.warn('[Agent][Quality] Answer validation found issues but no usable revision:', JSON.stringify({
      issues: validation.issues
    }));
    return { answer, changed: false, issues: validation.issues };
  } catch (error) {
    console.warn('[Agent][Quality] Answer validation skipped:', error.message);
    return { answer, changed: false, issues: [] };
  }
}

function formatMissingItems(items = []) {
  const unique = [...new Set(items.filter(Boolean))];
  return unique.length ? unique.map((item) => `- ${item}`).join('\n') : '- 暂无。';
}

function formatClarificationList(items = []) {
  const unique = [...new Set(items.filter(Boolean))].slice(0, 4);
  if (unique.length === 0) return '- 请补充采购对象、预算金额、适用地区或单位层级。';
  return unique.map((item, index) => `${index + 1}. ${item.replace(/^请/, '')}`).join('\n');
}

function getReplyHint(analysis = {}) {
  const object = analysis.slots?.procurementObject;
  const amount = analysis.slots?.amount?.raw || '';
  const pieces = [];

  if (object?.objectType === 'ambiguous_green_project') {
    pieces.push('事项性质：绿化养护服务 / 绿化施工或改造工程');
  }
  if (!analysis.slots?.amount?.valueYuan) {
    pieces.push('预算金额：例如 15万元');
  } else if (amount) {
    pieces.push(`预算金额：${amount}`);
  }
  pieces.push('地区或单位层级：例如 XX省省级 / XX市市级 / 部队或特殊单位');

  return pieces.join('；');
}

function hasRegionInfo(question = '') {
  return /(北京|北京市|上海|天津|重庆|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|内蒙古|广西|西藏|宁夏|新疆|省级|市级|县级|区级|中央|部委|军队|部队|政府单位|事业单位|本级财政)/.test(String(question));
}

function hasCatalogInfo(question = '', slots = {}) {
  return !(slots?.missingFields || []).includes('catalogStatus') ||
    /(集中采购目录|集采目录|采购目录|目录内|目录外|未列入目录|未纳入|没有纳入|不在目录|不属于目录|非目录|不是集中采购目录|框架协议|协议供货|电子卖场)/.test(String(question));
}

function isResolvedMissingItem(item, question, slots = {}) {
  const text = String(item || '');
  if (!text) return true;
  if (/region|地区|单位层级|特殊机构/.test(text)) {
    return !(slots?.missingFields || []).includes('region') || hasRegionInfo(question);
  }
  if (/catalogStatus|集中采购目录|框架协议|办公设备是否纳入/.test(text)) {
    return hasCatalogInfo(question, slots);
  }
  return false;
}

function isBlockingMissingItem(item = '') {
  const text = String(item);
  return !/公开招标数额标准|招标数额|限额标准|openTenderThreshold/.test(text);
}

function getBlockingMissingItems(analysis = {}) {
  const route = analysis.questionRoute?.route;
  const fields = [ ...(analysis.questionRoute?.clarificationQuestions || []) ];

  if ([ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(route)) {
    fields.push(
      ...(analysis.slots?.missingFields || []),
      ...(analysis.ruleResult?.missingFields || [])
    );
  } else if (analysis.ruleResult?.decisionType === 'ambiguous_procurement_object') {
    fields.push(...(analysis.ruleResult?.missingFields || []));
  }

  return [...new Set(fields.filter(Boolean))]
    .filter((item) => !isResolvedMissingItem(item, analysis.effectiveQuestion || '', analysis.slots || {}))
    .filter(isBlockingMissingItem);
}

function normalizeClarificationState(question, analysis = {}) {
  analysis.effectiveQuestion = question;
  const blockingMissingItems = getBlockingMissingItems(analysis);
  analysis.blockingMissingItems = blockingMissingItems;

  if (analysis.questionRoute) {
    analysis.questionRoute.clarificationQuestions = (analysis.questionRoute.clarificationQuestions || [])
      .filter((item) => blockingMissingItems.includes(item));
    analysis.questionRoute.clarificationNeeded = blockingMissingItems.length > 0;
  }
}

function hasNegativeCatalogStatement(question = '') {
  return /(未列入|未纳入|没有纳入|不在|不属于|非目录|不是).{0,8}(集中采购目录|集采目录|采购目录)|(集中采购目录|集采目录|采购目录).{0,8}(未列入|未纳入|没有纳入|不在|不属于|非目录|不是)/.test(String(question));
}

function shouldSkipChunkFusionForDirectEvidence(question, analysis = {}, results = []) {
  if (process.env.ENABLE_KNOWLEDGE_CHUNK_RETRIEVAL === 'false') return true;
  if (analysis?.questionRoute?.route !== ROUTES.SPECIAL_SCENARIO) return false;
  if (!isExpertHealthEvaluationScenario(question)) return false;

  const top = results[0];
  const topText = `${top?.doc?.metadata?.parentTitle || ''} ${top?.doc?.metadata?.title || ''} ${top?.doc?.text || ''}`;
  return (top?.score || 0) >= 50 &&
    /货物和服务招标投标管理办法|87号/.test(topText) &&
    /健康等特殊原因|依法补足后继续评标|无法及时补足|重新组建评标委员会/.test(topText);
}

function isExpertHealthEvaluationScenario(question = '') {
  const text = String(question || '');
  const hasEvaluationStage = /(评审|评标).{0,8}(途中|过程|过程中|期间|中|无法正常进行|不能正常进行)|评审途中|评标途中|评标中|评审中/.test(text);
  const hasExpertProblem = /(专家|评审专家|评标专家|评委|评标委员会成员).{0,16}(身体不适|生病|健康|缺席|离场|无法继续|不能继续|无法正常|不能正常|无法履职|不能履职)|(身体不适|生病|健康).{0,16}(专家|评审专家|评标专家|评委|评标委员会成员)/.test(text);
  return hasEvaluationStage && hasExpertProblem;
}

function isAwardNoticeIssueScenario(question = '') {
  const text = String(question || '');
  const hasAwardStage = /(中标|成交).{0,12}(公示|公告|候选|结果)|(公示|公告).{0,6}(期|期间)/.test(text);
  const hasIssue = /(举报|反馈|反映|异议|质疑|投诉|问题|线索)/.test(text);
  return hasAwardStage && hasIssue;
}

function formatAnswerAmount(amount = {}) {
  const value = Number(amount.valueYuan || 0);
  if (!value) return amount.raw || '未提供';
  if (value >= 10000 && value % 10000 === 0) return `${value / 10000}万元`;
  if (value >= 10000) return `${(value / 10000).toFixed(2).replace(/\.?0+$/, '')}万元`;
  return `${value}元`;
}

function findEvidence(results = [], predicate) {
  return results.find((result) => {
    const meta = result.doc?.metadata || {};
    const text = `${meta.parentTitle || ''} ${meta.title || ''} ${meta.clauseNumber || ''} ${result.doc?.text || ''}`;
    return predicate(text, meta, result.doc?.text || '');
  });
}

function splitEvidenceSentences(text = '') {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[。；;])/)
    .map(sentence => sentence.trim())
    .filter(Boolean);
}

function findProcurementThresholdEvidence(results = []) {
  const candidates = [];
  for (const result of results) {
    const meta = result.doc?.metadata || {};
    const titleText = `${meta.parentTitle || ''} ${meta.title || ''} ${meta.clauseNumber || ''}`;
    const bodyText = String(result.doc?.text || '');
    const searchable = `${titleText} ${bodyText}`;
    if (!/(万元|元)/.test(searchable)) continue;
    if (!/(限额|数额|金额达到|预算|公开招标|采购方式|提报|通专类别|物资|货物|服务采购项目|框架协议|电子卖场)/.test(searchable)) continue;

    const sentence = splitEvidenceSentences(bodyText)
      .find(item => /(万元|元)/.test(item) && /(限额|数额|金额达到|预算|公开招标|采购方式|提报|通专类别|物资|货物|服务采购项目|框架协议|电子卖场)/.test(item))
      || bodyText.replace(/\s+/g, ' ').slice(0, 180);
    const amountMatches = [...sentence.matchAll(/(\d+(?:\.\d+)?)\s*万?元/g)]
      .map(match => ({
        raw: match[0],
        valueYuan: match[0].includes('万') ? Number(match[1]) * 10000 : Number(match[1])
      }))
      .filter(item => Number.isFinite(item.valueYuan) && item.valueYuan > 0);
    candidates.push({
      result,
      sentence,
      amountMatches,
      score: Number(result.policyRankScore || 0) + (amountMatches.length ? 20 : 0) + getStructuredEvidenceBonus(result)
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || null;
}

function formatThresholdEvidenceSummary(thresholdEvidence, amount = {}) {
  if (!thresholdEvidence?.sentence) return null;
  const amountYuan = Number(amount?.valueYuan || 0);
  const matchedAmounts = thresholdEvidence.amountMatches || [];
  const trigger = matchedAmounts
    .filter(item => item.valueYuan > 0 && (!amountYuan || amountYuan >= item.valueYuan))
    .sort((a, b) => b.valueYuan - a.valueYuan)[0] || matchedAmounts[0] || null;
  const triggerText = trigger
    ? `该证据提到“${trigger.raw}”相关标准，当前预算${amountYuan ? formatAnswerAmount(amount) : '已提供'}${amountYuan && amountYuan >= trigger.valueYuan ? '已达到或超过该金额' : '需对照该金额判断'}。`
    : '该证据已命中金额、限额或提报规则。';
  return {
    triggerText,
    sentence: thresholdEvidence.sentence
  };
}

function formatEvidenceLine(result, summary, fallbackSource = '') {
  if (!result) return `- ${fallbackSource ? `${fallbackSource}：` : ''}${summary}`;
  const meta = result.doc?.metadata || {};
  const title = meta.parentTitle || meta.title || '相关法规';
  const clause = meta.clauseNumber ? `第${meta.clauseNumber}条` : '';
  return `- 《${title}》${clause}：${summary}`;
}

function collectLegalSourceLines(results = [], limit = 4) {
  const lines = [];
  for (const result of results) {
    const meta = result.doc?.metadata || {};
    if (meta.retrievalSource === 'policy_wiki') {
      for (const ref of (meta.sourceRefs || [])) {
        if (!ref?.sourceTitle) continue;
        lines.push(`- 《${ref.sourceTitle}》第${ref.clauseNumber || '-'}条`);
      }
      continue;
    }
    const title = meta.parentTitle || meta.title;
    if (!title) continue;
    lines.push(`- 《${title}》第${meta.clauseNumber || '-'}条`);
  }
  return [...new Set(lines)]
    .filter(line => !/第Wiki/.test(line))
    .slice(0, limit);
}

function generatePolicyLookupAnswer(analysis = {}, results = []) {
  const { slots } = analysis;
  const urgent = Boolean(slots?.flags?.urgent);
  const wikiHit = urgent
    ? results.find(result =>
        result.doc?.metadata?.retrievalSource === 'policy_wiki' &&
        /(应急|紧急|不可预见)/.test(`${result.doc.metadata.title || ''}\n${result.doc.text || ''}`)
      )
    : null;

  if (urgent && wikiHit) {
    const sourceLines = collectLegalSourceLines([wikiHit, ...results], 5).join('\n') || '- 当前知识页已命中紧急采购相关内容，但来源条款仍需进一步核对。';
    return `【初步判断】
“应急采购”不是一个可以随意套用的采购捷径。当前知识库已命中紧急、不可预见、不能按正常程序满足需要等相关规定，办理时应先证明紧急事实，再按适用条款和本单位内控制度确定能否采用非公开招标、单一来源、竞争性谈判等路径。

【还需确认】
- 紧急事项是否属于不可预见，且确实无法按正常采购周期完成。
- 采购对象属于货物、服务还是工程；不同对象适用的程序和审批口径可能不同。
- 本地区、本单位是否有更细的应急采购审批、备案、事后补正和留痕要求。

【适用依据】
${sourceLines}

【办理建议】
1. 先形成书面事实说明，写清紧急原因、发生时间、无法按正常程序采购的原因和风险后果。
2. 对照本级制度选择采购方式；如确需缩短或调整程序，应先履行内部审批或财政监管要求。
3. 采购完成后补齐需求、预算、审批、谈判/报价、验收和归档材料，保证全过程可追溯。

【风险提示】
- 不能把计划不周、启动较晚、一般时间紧直接包装成应急采购。
- 证据不足时直接绕开公开招标或常规程序，容易形成采购方式适用错误。`;
  }

  const topic = urgent ? '应急采购' : '该政策事项';
  return `【初步判断】
该问题属于政策规定查询。当前检索结果没有充分命中“${topic}”的直接专门规定，因此不宜直接给出完整制度结论。

【还需确认】
- 所称“应急”是否属于不可预见、紧急且无法按正常采购程序完成的情形。
- 采购对象属于货物、服务还是工程。
- 是否有本地区、本单位关于应急采购或紧急采购的专项制度。

【适用依据】
当前检索依据不足。已检索到的非招标采购方式等通用条款可作为进一步检索方向，但不能直接等同于“应急采购专门规定”。

【办理建议】
- 优先检索“紧急情况、不能满足用户紧急需要、应急采购、不可预见”等关键词。
- 同步核对本单位内控制度和财政部门关于应急采购的规定。
- 如确需缩短或变更采购程序，应形成书面说明、审批记录和事后补充备案材料。

【风险提示】
- 不得把一般时间紧、计划不周等情况简单认定为应急采购。
- 证据不足时直接适用非公开招标或单一来源，存在程序违规风险。`;
}

function generateExpertHealthEvaluationAnswer(question, results = []) {
  const directRule = findEvidence(results, (text) =>
    /货物和服务招标投标管理办法|87号/.test(text) &&
    /健康等特殊原因|无法及时补足|重新组建评标委员会|停止评标活动|封存所有投标文件/.test(text)
  );
  const organizerRule = findEvidence(results, (text) =>
    /货物和服务招标投标管理办法|87号/.test(text) &&
    /组织评标工作|维护评标秩序|独立评审|评标纪律/.test(text)
  );
  const committeeRule = findEvidence(results, (text) =>
    /货物和服务招标投标管理办法|87号/.test(text) &&
    /评标委员会由采购人代表和评审专家组成|随机方式抽取评审专家/.test(text)
  );
  const expertDutyRule = findEvidence(results, (text) =>
    /评审专家管理办法|评标专家和评标专家库管理办法/.test(text) &&
    /正常履行职责的身体|独立评审|客观公正|评标工作纪律/.test(text)
  );

  return `【初步判断】
你这个问题已经说清楚了发生阶段：是在评审/评标过程中。处理思路不是继续追问阶段，而是先判断专家是否还能继续独立、客观履职；如果身体不适已经影响评审正常进行，应立即暂停相应评审活动并按规则处理评标委员会组成问题。

【还需确认】
- 只需要现场确认一个事实：该专家是否已经无法继续完成独立评审、签署评审意见或参与形成评审报告。
- 同步核对本项目采购文件、交易平台或本单位内控制度中是否有更细的现场操作要求；没有更细规定时，可按国家层面的评标委员会补足、停止评标、封存资料、重新组建规则办理。

【适用依据】
${formatEvidenceLine(directRule, '评标中因评标委员会成员缺席、回避或者健康等特殊原因导致组成不符合规定的，应依法补足后继续评标；无法及时补足的，应停止评标、封存资料并依法重新组建评标委员会。')}
${formatEvidenceLine(organizerRule, '采购人或者采购代理机构负责组织评标，负有宣布纪律、维护评标秩序、监督评标委员会按规定独立评审等职责。')}
${formatEvidenceLine(committeeRule, '规定了评审专家抽取方式；评标委员会成员人数和专家比例还应按相应采购方式规则核对。', '《货物和服务招标投标管理办法_87号》第47条、第48条')}
${formatEvidenceLine(expertDutyRule, '要求评标专家具备正常履职身体条件，并依法独立、客观、公正履职。', '《评标专家和评标专家库管理办法》第6条、第8条、第9条')}

【办理建议】
1. 立即暂停该专家参与的评审工作，记录身体不适发生时间、现场表现、是否能继续履职、在场人员和已完成评审进度。
2. 如果补足或更换专家后评标委员会组成仍符合法定人数和专家比例，可以依法补足后继续评标；被更换专家已经作出的评标意见不应继续作为有效意见使用。
3. 如果无法及时补足评标委员会成员，应停止评标活动，封存所有投标文件、开标评标资料和过程记录，依法重新组建评标委员会进行评标。
4. 将暂停、补足、更换、重新组建等处理情况形成书面记录，随采购文件一并归档；如平台或财政部门有报备要求，按其要求同步办理。

【风险提示】
- 不能为了赶进度让已无法正常履职的专家继续评审，否则会影响独立评审和评审结论效力。
- 违法确定或更换评标委员会成员，或者未按规定重新组建评标委员会，可能导致相关评标结论无效。
- 如果本单位另有更严格的内控制度或交易平台规则，应在不低于国家规则要求的前提下同步执行。`;
}

function generateAwardNoticeIssueAnswer(question, results = []) {
  const isSingleSource = /单一来源/.test(question);
  const supplierKnown = /(参与采购活动的供应商|供应商|投标人|响应供应商|报价供应商)/.test(question);
  const rightsIssueKnown = /(权益受到损害|自身权益|自己权益|认为.{0,12}(中标|成交|结果|采购过程|采购文件).{0,12}(损害|不当|违法|违规)|质疑)/.test(question);
  const stageKnown = /(中标|成交).{0,10}(公示|公告|候选|结果)|(公示|公告).{0,8}(期|期间)|中标通知书|合同签订前|已签合同/.test(question);
  const resultNoticeRule = findEvidence(results, (text) =>
    /货物和服务招标投标管理办法|87号/.test(text) &&
    /中标结果公告|中标公告期限|中标通知书|不得违法改变中标结果/.test(text)
  );
  const challengeRule = findEvidence(results, (text) =>
    /政府采购质疑和投诉办法|94号/.test(text) &&
    /中标、成交结果|中标成交结果|知道或者应知其权益受到损害|七个工作日|7个工作日|提出质疑/.test(text)
  );
  const challengeReceiverRule = findEvidence(results, (text) =>
    /政府采购质疑和投诉办法|94号/.test(text) &&
    /质疑函|接收方式|联系部门|联系电话|通讯地址/.test(text)
  );
  const singleSourceRule = findEvidence(results, (text) =>
    /非招标采购方式管理办法|74号/.test(text) &&
    /单一来源采购方式公示|公示有异议|书面意见反馈|补充论证|异议成立/.test(text)
  );

  const sourceLines = collectLegalSourceLines(results, 6).join('\n') ||
    '- 当前知识库未命中完整组合条款，以下按政府采购结果公告、质疑投诉、单一来源公示异议的一般国家规则给出办理口径。';
  const confirmationItems = [];
  if (!supplierKnown) confirmationItems.push('反馈人身份：是参与采购活动的供应商，还是其他单位、个人或内部人员。');
  if (!rightsIssueKnown) confirmationItems.push('反馈内容指向：是认为中标/成交结果损害其权益，还是举报违法违规线索、事实错误、资格条件问题等。');
  if (!stageKnown) confirmationItems.push('当前阶段：是中标/成交结果公告期、合同签订前，还是已经发出中标通知书或签订合同。');
  const confirmationText = confirmationItems.length
    ? confirmationItems.map(item => `- ${item}`).join('\n')
    : '- 你已说明提出人是参与采购活动的供应商，且问题发生在中标/成交公示期间。下一步重点核对质疑事项是否指向其权益受损，以及是否在法定质疑期限内。';
  const supplierAdvice = supplierKnown
    ? '2. 由于提出人是参与采购活动的供应商，应按质疑程序接收其书面质疑函；重点核对其是否主张采购文件、采购过程或中标/成交结果使自身权益受到损害，并按规定办理、答复。'
    : '2. 如果提出人是供应商且主张自身权益受损，引导其按质疑程序提交书面质疑函；采购人或代理机构按采购文件载明渠道接收、办理和答复。';

  return `【初步判断】
${supplierKnown ? '你已补充提出人是参与采购活动的供应商，因此这件事应优先按“供应商质疑”路径处理。不能仅因有人提出质疑就直接暂停或推翻中标结果，应先依法接收、审查和答复质疑。' : '这种情况不能简单按“有人举报就暂停/推翻中标结果”处理。先把来件分流：如果是供应商认为中标/成交结果使自己权益受损，优先按政府采购质疑、投诉程序处理；如果是社会举报或内部线索，应登记核实，必要时报财政部门或监督部门；如果事项其实是“单一来源采购方式公示”期间的异议，则适用单一来源公示异议处理规则。'}

【还需确认】
${confirmationText}

【适用依据】
${formatEvidenceLine(resultNoticeRule, '中标人确定后应按规定发布中标结果公告；中标通知书发出后，采购人不得违法改变中标结果。', '《货物和服务招标投标管理办法_87号》第69条、第70条')}
${formatEvidenceLine(challengeRule, '供应商认为采购文件、采购过程、中标或成交结果使其权益受到损害的，可以在知道或者应知权益受损之日起七个工作日内，以书面形式向采购人、采购代理机构提出质疑。', '《政府采购质疑和投诉办法_94号》第10条')}
${formatEvidenceLine(challengeReceiverRule, '采购人、采购代理机构应在采购文件中载明接收质疑函的方式、联系部门、联系电话和通讯地址等信息。', '《政府采购质疑和投诉办法_94号》第7条')}
${formatEvidenceLine(singleSourceRule, '单一来源采购方式公示有异议的，可在公示期内书面反馈；采购人、代理机构应在公示期满后组织补充论证，并按异议是否成立分别处理。', '《非招标采购方式管理办法_74号》第39条、第40条')}

【办理建议】
1. 先登记来件：记录收到时间、提出人、联系方式、项目名称、反馈事项、证据材料和当前采购节点。
${supplierAdvice}
3. 如果只是举报线索，也应组织核实；线索涉及违法违规、影响中标/成交结果或需要监管认定的，按本单位内控和财政监管渠道报送处理。
4. 在核实和法定程序完成前，不宜仅凭举报直接改变中标/成交结果；已经发出中标通知书的，更要避免违法改变结果。
5. ${isSingleSource ? '本问题如果明确是单一来源采购方式公示异议，应重点执行“公示期内书面反馈、公示期满后补充论证、异议成立则改用其他方式”的路径。' : '如果反馈内容实际针对“拟采用单一来源方式”的公示，而不是中标/成交结果公告，应切换到单一来源公示异议路径处理。'}

【风险提示】
- 把普通举报、供应商质疑、投诉和单一来源公示异议混在一起处理，容易造成程序错位。
- 未核实事实就改变中标/成交结果，或者对依法提出的质疑不接收、不答复，都会引发投诉和程序风险。
- 若本单位或北京市本级制度对公告期线索核查、暂停签约、报备有更细要求，应同步执行。`;
}

function generateMethodDecisionAnswer(question, analysis = {}, results = []) {
  const { slots, ruleResult } = analysis;
  const object = slots?.procurementObject?.objectName || '采购对象';
  const amountText = formatAnswerAmount(slots?.amount);
  const regionKnown = hasRegionInfo(question);
  const catalogKnown = hasCatalogInfo(question, slots);
  const notInCatalog = hasNegativeCatalogStatement(question);
  const thresholdEvidence = findProcurementThresholdEvidence(results);
  const thresholdSummary = formatThresholdEvidenceSummary(thresholdEvidence, slots?.amount);
  const sourceLines = collectLegalSourceLines(results.slice(0, 6), 4).join('\n') || '- 当前未命中足够直接的条款，请继续核对本地目录和限额文件。';

  const catalogSentence = catalogKnown
    ? (notInCatalog ? '你已说明该事项不属于集中采购目录，下一步重点转为核对分散采购限额和公开招标数额标准。' : '你已提供目录/框架协议信息，应按该目录或框架协议状态继续判断。')
    : '还需要核对是否属于集中采购目录、框架协议、协议供货或电子卖场范围。';

  const thresholdCheckTarget = regionKnown
    ? '北京市或本级预算单位当前适用的公开招标数额标准'
    : '适用地区、单位层级及对应的公开招标数额标准';

  const thresholdCheckText = regionKnown
    ? `当前知识库没有直接命中“${thresholdCheckTarget}”的具体金额。为把判断落到可执行结论，建议办理前查阅北京市最新政府采购目录及标准、本单位内部采购制度，或咨询本单位采购管理部门。`
    : '当前还缺少适用地区或单位层级，知识库也没有足够信息直接锁定公开招标数额标准。建议先确认本项目适用的地区、单位层级，再核对对应目录、限额和公开招标标准。';

  const thresholdSentence = regionKnown
    ? `核实${thresholdCheckTarget}后，如果${amountText}达到该标准，原则上走公开招标；确需采用非公开招标方式的，应按规定履行批准程序。`
    : '还需要补充地区或单位层级后核对公开招标数额标准。';

  const evidenceAwareCheckText = thresholdSummary
    ? `知识库已命中与金额/限额/提报路径有关的内部规则：${thresholdSummary.triggerText} 原文要点：“${thresholdSummary.sentence}” 仍建议同步核对该规则适用的单位层级、通专类别和是否还有更新版本。`
    : thresholdCheckText;

  const evidenceAwareThresholdSentence = thresholdSummary
    ? `先按命中的内部限额/提报规则处理：${thresholdSummary.triggerText} 办理时把项目预算、品类、是否目录内和提报单位写进采购方式选择说明。`
    : thresholdSentence;
  const methodSelectionSentence = thresholdSummary
    ? `如果内部规则已明确${thresholdSummary.triggerText.replace(/。$/, '')}，应优先按该限额/提报路径推进；只有在确认未达到对应限额或另有更具体规则时，再结合采购需求特点和本单位内控制度，在竞争性谈判、询价等法定方式中选择。`
    : `如果${amountText}未达到公开招标数额标准，则结合分散采购限额、采购需求特点和本单位内控制度，在竞争性谈判、询价等法定方式中选择；不能只因为“未纳入集中采购目录”就直接自行采购。`;

  return `【初步判断】
这件事已经可以先按“货物采购”路径判断：采购对象是${object}，预算为${amountText}。${catalogSentence}

【还需确认】
${evidenceAwareCheckText}

【适用依据】
${sourceLines}

【办理建议】
1. 先按货物采购立项，确认预算、需求参数和是否存在框架协议、电子卖场等本地执行渠道。
2. ${evidenceAwareThresholdSentence}
3. ${methodSelectionSentence}
4. 形成采购实施计划、需求论证、预算依据和方式选择说明，按本级财政或单位内控要求备案/审批。

【风险提示】
- 电脑属于常见办公设备，目录、框架协议、电子卖场和内部提报规则变化较快，办理前必须查本地区、本级或本单位最新目录和标准。
- ${amountText}金额不低，若已达到公开招标数额标准而未公开招标，容易形成采购方式适用错误。
- ${ruleResult?.riskWarnings?.[0] || '仅凭预算金额不能最终确定采购方式，需同时核验目录、限额和地方规定。'}`;
}

function generateDeterministicAnswer(question, analysis = {}, results = []) {
  const { questionRoute, slots, ruleResult } = analysis;
  const object = slots?.procurementObject || {};
  const amountText = slots?.amount?.valueYuan ? `${slots.amount.valueYuan}元` : slots?.amount?.raw || '未提供';
  const missingItems = [
    ...(questionRoute?.clarificationQuestions || []),
    ...(ruleResult?.missingFields || [])
  ];

  if (
    [ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(questionRoute?.route) &&
    ruleResult?.decisionType === 'procurement_method' &&
    !questionRoute?.clarificationNeeded
  ) {
    return generateMethodDecisionAnswer(question, analysis, results);
  }

  if (ruleResult?.decisionType === 'ambiguous_procurement_object') {
    return `【初步判断】
我先把这个事项收口一下：你说的“${object.objectName || '采购对象不明确'}”，预算为${amountText}，现在最关键的不是马上选采购方式，而是先判定它到底是服务还是工程。这个判断会直接影响后面的流程、限额标准和适用规则。

【还需确认】
请你直接补充下面几点，我就能继续往下判断：
${formatClarificationList(missingItems)}

你可以直接按这个格式回复：${getReplyHint(analysis)}。

【适用依据】
在项目属性未确认前，不能把它直接套入服务采购或工程采购。现阶段应先完成“项目性质”判断，再匹配本级目录、限额和采购方式依据。

【办理建议】
- 如果只是日常养护、修剪、保洁、绿植租摆，优先按服务采购路径继续核验。
- 如果包含土建、硬化、景观改造、种植工程量或施工内容，优先按工程/修缮路径继续核验。
- 补齐地区和单位层级后，再核对本级采购限额、公开招标数额标准和目录/框架协议要求。

【风险提示】
- 不能仅凭预算金额直接决定采购方式。
- 项目属性不清时直接启动采购，后续容易被认为程序适用错误或规避监管。`;
  }

  if (questionRoute?.route === ROUTES.SPECIAL_SCENARIO) {
    if (isExpertHealthEvaluationScenario(question)) {
      return generateExpertHealthEvaluationAnswer(question, results);
    }
    if (isAwardNoticeIssueScenario(question)) {
      return generateAwardNoticeIssueAnswer(question, results);
    }

    return `【初步判断】
该问题属于采购活动中的特殊情形处置。当前检索证据没有直接命中“评标专家身体不适”的专门条款，因此不能把通用采购方式条款当作直接依据。

【还需确认】
- 发生阶段是评标/评审开始前、评审过程中，还是评审结束后。
- 专家是否已无法继续独立、客观履职。
- 当地财政部门、交易平台或采购文件是否有专家补抽、更换、暂停评审的操作规则。

【适用依据】
当前检索依据不足，未发现可直接引用的专家身体不适处置条款。应继续检索或补充本地评审专家管理、交易平台现场管理、采购文件约定等制度依据。

【办理建议】
- 先暂停相关评审活动，做好现场记录，由采购人或代理机构确认情况。
- 如专家无法继续履职，按当地专家管理和交易平台规则办理补抽、更换或重新组织评审。
- 全过程留痕，包括时间、原因、在场人员、已完成评审情况、后续处理决定。

【风险提示】
- 不应在依据不足时强行继续评审。
- 更换专家或继续评审的程序不规范，可能引发质疑、投诉或评审结果被否定。`;
  }

  if (questionRoute?.route === ROUTES.POLICY_LOOKUP) {
    return generatePolicyLookupAnswer(analysis, results);
  }

  if (questionRoute?.clarificationNeeded) {
    return `【初步判断】
这件事已经可以先收口到“${object.objectName || object.objectType || slots?.category || '采购事项'}”相关的${questionRoute.route === ROUTES.METHOD_DECISION ? '采购方式判断' : '办理流程判断'}。现在不是重新让你描述一遍问题，而是还缺少会直接影响结论的关键条件；补齐后我就能继续给出更具体的办理路径。

【还需确认】
${formatClarificationList(missingItems)}

你可以直接补一句，例如：${getReplyHint(analysis)}。

【适用依据】
当前阶段先不强行套用具体条款。采购方式和流程通常取决于采购对象、预算金额、地区/单位层级、目录或框架协议状态等条件。

【办理建议】
- 先补齐上面几个事实，我会沿用当前问题继续判断，不需要重新提问。
- 如果你暂时不清楚目录或限额，可以先告诉我地区和单位层级，我会按“需核对目录/限额”的方式给出下一步清单。
- 如果事项本身有紧急、涉密、进口、单一来源等特殊情况，也请一并说明。

【风险提示】
- 信息不完整时直接给最终采购方式，容易造成程序适用错误。
- 地方目录、限额和单位层级差异较大，不能只按预算金额判断。`;
  }

  return generateFallbackAnswer(results, question);
}

function prepareConversationQuestion(question, userContext = {}) {
  const sessionId = ensureSessionId(userContext.sessionId);
  const previousState = getConversationState(sessionId);

  if (isClarificationResponse(question, previousState)) {
    const effectiveQuestion = buildClarifiedQuestion(question, previousState);
    console.log('[Agent][Conversation] clarification merged:', JSON.stringify({
      sessionId,
      originalQuestion: previousState.originalQuestion,
      userSupplement: question,
      effectiveQuestion
    }));
    return {
      sessionId,
      originalQuestion: question,
      effectiveQuestion,
      previousState,
      isClarificationTurn: true
    };
  }

  return {
    sessionId,
    originalQuestion: question,
    effectiveQuestion: question,
    previousState,
    isClarificationTurn: false
  };
}

function buildClarificationStatePayload(question, effectiveQuestion, analysis = {}) {
  const missingFields = [
    ...(analysis.questionRoute?.clarificationQuestions || []),
    ...(analysis.ruleResult?.missingFields || []),
    ...(analysis.retrievalPlan?.missingFields || [])
  ];

  return {
    originalQuestion: question,
    effectiveQuestion,
    route: analysis.questionRoute?.route || null,
    domainRelevance: analysis.questionRoute?.domainRelevance || null,
    missingFields: [...new Set(missingFields.filter(Boolean))],
    clarificationQuestions: analysis.questionRoute?.clarificationQuestions || [],
    slots: analysis.slots,
    ruleResult: analysis.ruleResult,
    retrievalPlan: analysis.retrievalPlan
  };
}

function shouldAwaitClarification(analysis = {}) {
  const route = analysis.questionRoute?.route;
  return Boolean(
    analysis.questionRoute?.clarificationNeeded &&
    [ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(route)
  );
}

function updateConversationStateAfterAnswer(sessionId, question, effectiveQuestion, analysis = {}) {
  if (!sessionId) return null;

  if (shouldAwaitClarification(analysis)) {
    const saved = saveClarificationState(sessionId, buildClarificationStatePayload(question, effectiveQuestion, analysis));
    return getConversationSnapshot(sessionId) || saved;
  }

  if (isSimplifiedWeKnoraMode() && analysis.questionRoute?.route !== ROUTES.OFF_TOPIC) {
    saveOpenContextState(sessionId, {
      ...buildClarificationStatePayload(question, effectiveQuestion, analysis),
      clarificationQuestions: []
    });
    return null;
  }

  clearConversationState(sessionId);
  return null;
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
  return text.replace(/<\|im_start\|>think[\s\S]*?<\|im_end\|>/g, '').trim();
  // 移除 <|im_start|>think ... <|im_end|> 块（包含标记本身）
  return text.replace(/<\|im_start\|>think[\s\S]*?<\|im_end\|>/g, '').trim();
}

/**
 * 非流式调用（fallback 使用）
 * 彻底去掉超时限制
 */
function isInternalProvider() {
  return process.env.LLM_PROVIDER === 'internal';
}

function getInternalApiType() {
  return process.env.LLM_INTERNAL_API_TYPE || 'ollama-compatible';
}

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function openAIChatEndpoint(baseUrl) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  if (normalized.endsWith('/chat/completions')) return normalized;
  return `${normalized}/chat/completions`;
}

function getInternalApiHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const apiKey = process.env.LLM_INTERNAL_API_KEY;
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

function buildInternalChatBody(prompt, { stream, maxTokens }) {
  return {
    model: process.env.LLM_INTERNAL_CHAT_MODEL || process.env.LLM_MODEL || 'qwen2.5:32b',
    messages: [
      { role: 'system', content: 'Answer directly and concisely. Do not reveal hidden reasoning.' },
      { role: 'user', content: prompt }
    ],
    temperature: Number(process.env.LLM_TEMPERATURE ?? 0.01),
    max_tokens: maxTokens,
    stream
  };
}

function parseOpenAIContent(data) {
  return data?.choices?.[0]?.message?.content ||
    data?.choices?.[0]?.text ||
    data?.message?.content ||
    '';
}

async function callInternalChat(prompt, contextSize = 32768) {
  const apiUrl = process.env.LLM_INTERNAL_API_URL || process.env.LLM_API_URL;
  if (!apiUrl) throw new Error('Internal LLM API URL is not configured');
  const maxTokens = readPositiveIntEnv('QA_FINAL_NUM_PREDICT', DEFAULT_FINAL_NUM_PREDICT, {
    min: 256,
    max: 4096
  });

  console.log('[Agent][InternalAPI] final generation request:', JSON.stringify({
    model: process.env.LLM_INTERNAL_CHAT_MODEL || process.env.LLM_MODEL,
    promptChars: prompt.length,
    contextSize,
    maxTokens
  }));

  const response = await fetch(openAIChatEndpoint(apiUrl), {
    method: 'POST',
    headers: getInternalApiHeaders(),
    body: JSON.stringify(buildInternalChatBody(prompt, { stream: false, maxTokens }))
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Internal LLM API error: ${response.status} ${body.substring(0, 160)}`);
  }

  const data = await response.json();
  const rawContent = parseOpenAIContent(data);
  return stripThinkingSection(rawContent) || rawContent || '';
}

async function* callInternalChatStream(prompt, contextSize = 32768, options = {}) {
  const apiUrl = process.env.LLM_INTERNAL_API_URL || process.env.LLM_API_URL;
  if (!apiUrl) throw new Error('Internal LLM API URL is not configured');
  const maxTokens = readPositiveIntEnv('QA_FINAL_NUM_PREDICT', DEFAULT_FINAL_NUM_PREDICT, {
    min: 256,
    max: 4096
  });
  const requestStartedAt = Date.now();
  let firstTokenAt = null;
  let tokenCount = 0;

  console.log('[Agent][InternalAPI] final stream request:', JSON.stringify({
    model: process.env.LLM_INTERNAL_CHAT_MODEL || process.env.LLM_MODEL,
    promptChars: prompt.length,
    contextSize,
    maxTokens
  }));

  const response = await fetch(openAIChatEndpoint(apiUrl), {
    method: 'POST',
    headers: getInternalApiHeaders(),
    body: JSON.stringify(buildInternalChatBody(prompt, { stream: true, maxTokens })),
    signal: options.signal
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Internal LLM API error: ${response.status} ${body.substring(0, 160)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const payload = line.startsWith('data:') ? line.slice(5).trim() : line;
      if (!payload || payload === '[DONE]') continue;

      try {
        const data = JSON.parse(payload);
        const token = data?.choices?.[0]?.delta?.content ||
          data?.choices?.[0]?.message?.content ||
          data?.choices?.[0]?.text ||
          '';
        if (!token) continue;

        tokenCount += 1;
        if (!firstTokenAt) {
          firstTokenAt = Date.now();
          console.log(`[Agent][InternalAPI] first token in ${firstTokenAt - requestStartedAt}ms`);
        }
        yield token;
      } catch {
        // Skip malformed stream fragments.
      }
    }
  }

  if (!firstTokenAt) {
    console.log(`[Agent][InternalAPI] stream ended without content in ${Date.now() - requestStartedAt}ms`);
    throw new Error('Internal LLM stream ended without displayable content');
  }

  console.log('[Agent][InternalAPI] stream done:', JSON.stringify({
    totalMs: Date.now() - requestStartedAt,
    firstTokenMs: firstTokenAt - requestStartedAt,
    chunks: tokenCount
  }));
}

async function callOllama(prompt, contextSize = 32768) {
  if (isInternalProvider() && getInternalApiType() === 'openai-compatible') {
    return callInternalChat(prompt, contextSize);
  }

  const apiUrl = isInternalProvider()
    ? (process.env.LLM_INTERNAL_API_URL || process.env.LLM_API_URL || 'http://localhost:11434')
    : (process.env.LLM_API_URL || 'http://localhost:11434');
  const model = isInternalProvider()
    ? (process.env.LLM_INTERNAL_CHAT_MODEL || process.env.LLM_MODEL || 'deepseek-r1:32b')
    : await resolveModel();
  const headers = isInternalProvider() ? getInternalApiHeaders() : { 'Content-Type': 'application/json' };
  
  const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/chat`, {
    method: 'POST',
    headers,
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
    })
    // 没有 signal → 没有超时，无限等待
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

  const cleanContent = stripThinkingSection(rawContent);
  
  // 剥离 think 标记块，只保留实际回答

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
async function* callOllamaStream(prompt, contextSize = 32768, options = {}) {
  if (isInternalProvider() && getInternalApiType() === 'openai-compatible') {
    yield* callInternalChatStream(prompt, contextSize, options);
    return;
  }

  const apiUrl = isInternalProvider()
    ? (process.env.LLM_INTERNAL_API_URL || process.env.LLM_API_URL || 'http://localhost:11434')
    : (process.env.LLM_API_URL || 'http://localhost:11434');
  const model = isInternalProvider()
    ? (process.env.LLM_INTERNAL_CHAT_MODEL || process.env.LLM_MODEL || 'deepseek-r1:32b')
    : await resolveModel();
  const headers = isInternalProvider() ? getInternalApiHeaders() : { 'Content-Type': 'application/json' };
  const signal = options.signal;
  const numPredict = readPositiveIntEnv('QA_FINAL_NUM_PREDICT', DEFAULT_FINAL_NUM_PREDICT, {
    min: 256,
    max: 4096
  });
  const requestStartedAt = Date.now();
  let firstTokenAt = null;
  let tokenCount = 0;

  console.log('[Agent][Ollama] final generation request:', JSON.stringify({
    model,
    promptChars: prompt.length,
    contextSize,
    numPredict
  }));
  
  const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: '禁止任何内部思考，禁止输出标签，直接给出简短最终答案，不要推理步骤。' },
        { role: 'user', content: prompt }
      ],
      options: {
        temperature: 0.01,       // 极低温度 → 抑制思考波动
        num_ctx: contextSize,
        num_predict: numPredict,
        // 注意：不要用 stop 拦截 <|im_start|>，这是 Qwen3 的正常格式标记
      },
      stream: true
    }),
    signal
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
          tokenCount += 1;
          if (!firstTokenAt) {
            firstTokenAt = Date.now();
            console.log(`[Agent][Ollama] first token in ${firstTokenAt - requestStartedAt}ms`);
          }
          yield data.message.content;
        }
        if (data.done) {
          const elapsed = Date.now() - requestStartedAt;
          console.log('[Agent][Ollama] stream done:', JSON.stringify({
            totalMs: elapsed,
            firstTokenMs: firstTokenAt ? firstTokenAt - requestStartedAt : null,
            chunks: tokenCount,
            evalCount: data.eval_count,
            evalDurationMs: data.eval_duration ? Math.round(data.eval_duration / 1000000) : null
          }));
        }
      } catch { /* 跳过解析失败的行 */ }
    }
  }

  if (!firstTokenAt) {
    console.log(`[Agent][Ollama] stream ended without content in ${Date.now() - requestStartedAt}ms`);
    throw new Error('Ollama 流式生成结束但没有返回可展示内容');
  }
}

// ========== 问答历史记录 ==========

/**
 * 保存问答历史到数据库
 * 失败不抛出错误，避免影响主流程
 */
async function saveQAHistory(data) {
  try {
    const pool = await getPool();
    await pool.execute(
      `INSERT INTO qa_history
       (id, question, answer, sources, user_id, response_time_ms)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        data.id || randomUUID(),
        data.question,
        data.answer,
        JSON.stringify(data.sources || []),
        data.user_id || null,
        data.response_time || 0
      ]
    );
  } catch (error) {
    console.error('[QA History] 保存失败:', error.message);
    // 不抛出错误，避免影响主流程
  }
}

// ========== 相关问题推荐 ==========

/**
 * 检测问题类型
 */
function detectQuestionType(question) {
  if (question.includes('限额') || question.includes('标准') || question.includes('金额')) return 'threshold';
  if (question.includes('流程') || question.includes('步骤') || question.includes('程序')) return 'process';
  if (question.includes('方式') || question.includes('方法') || question.includes('如何选择')) return 'method';
  if (question.includes('条件') || question.includes('要求') || question.includes('资格')) return 'requirement';
  if (question.includes('资料') || question.includes('材料') || question.includes('文件')) return 'document';
  if (question.includes('时限') || question.includes('时间') || question.includes('多久')) return 'timeline';
  return 'general';
}

/**
 * 根据问题类型获取预设推荐问题
 */
function getQuestionsByType(type) {
  const typeQuestions = {
    'threshold': [
      '不同采购方式的限额标准是多少？',
      '如何确定采购预算？',
      '分散采购限额标准如何规定？'
    ],
    'process': [
      '公开招标的完整流程是什么？',
      '采购文件编制有哪些步骤？',
      '评标流程包括哪些环节？'
    ],
    'method': [
      '如何选择合适的采购方式？',
      '竞争性谈判的适用情形有哪些？',
      '单一来源采购需要什么条件？'
    ],
    'requirement': [
      '供应商资格条件有哪些？',
      '采购需求的编制要求是什么？',
      '评审专家需要满足什么条件？'
    ],
    'document': [
      '采购申请需要哪些材料？',
      '招标文件应包含哪些内容？',
      '合同签订需要准备什么文件？'
    ],
    'timeline': [
      '采购流程一般需要多长时间？',
      '招标公告发布期限是多久？',
      '质疑答复的时限要求是什么？'
    ],
    'general': [
      '政府采购的基本原则是什么？',
      '采购监督管理的主要内容有哪些？',
      '政府采购法的适用范围是什么？'
    ]
  };

  return typeQuestions[type] || typeQuestions['general'];
}

/**
 * 生成相关问题推荐
 * 基于关键词相似、引用法规、问题类型三个维度
 */
async function generateRelatedQuestions(question, sources) {
  const recommendations = [];

  try {
    const pool = await getPool();

    // 1. 基于关键词的相似问题（从历史记录中查找）
    const keywords = extractKeywords(question);
    if (keywords.length > 0) {
      const likeConditions = keywords.map(() => 'question LIKE ?').join(' OR ');
      const likeParams = keywords.map(k => `%${k}%`);

      const [similarQuestions] = await pool.execute(
        `SELECT DISTINCT question, COUNT(*) as count
         FROM qa_history
         WHERE question != ?
           AND (${likeConditions})
         GROUP BY question
         ORDER BY count DESC
         LIMIT 3`,
        [question, ...likeParams]
      );

      recommendations.push(...similarQuestions.map(item => ({
        question: item.question,
        reason: '相似问题',
        score: item.count * 10
      })));
    }

    // 2. 基于引用法规的相关问题
    if (sources && sources.length > 0) {
      const regulationIds = sources.map(s => s.id).filter(Boolean).slice(0, 3);

      if (regulationIds.length > 0) {
        // 查找引用了相同法规的其他问题
        const [relatedByReg] = await pool.execute(
          `SELECT DISTINCT question,
                  (LENGTH(sources) - LENGTH(REPLACE(sources, ?, ''))) as match_count
           FROM qa_history
           WHERE question != ?
             AND sources IS NOT NULL
             AND sources != 'null'
             AND sources != '[]'
           HAVING match_count > 0
           ORDER BY match_count DESC
           LIMIT 2`,
          [regulationIds[0], question]
        );

        recommendations.push(...relatedByReg.map(item => ({
          question: item.question,
          reason: '相关法规',
          score: item.match_count * 15 + 10
        })));
      }
    }

    // 3. 基于问题类型的推荐
    const questionType = detectQuestionType(question);
    const typeQuestions = getQuestionsByType(questionType);

    recommendations.push(...typeQuestions.map(q => ({
      question: q,
      reason: '同类问题',
      score: 5
    })));

  } catch (error) {
    console.error('[Related Questions] 生成推荐失败:', error.message);
  }

  // 去重、排序、限制数量
  const uniqueQuestions = Array.from(
    new Map(recommendations.map(item => [item.question, item])).values()
  );

  // 过滤掉与当前问题完全相同的
  const filtered = uniqueQuestions.filter(item => item.question !== question);

  return filtered
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ question, reason }) => ({ question, reason }));
}

/**
 * 提取问题中的关键词（用于相似问题匹配）
 */
function extractKeywords(question) {
  // 清洗问题
  const cleaned = cleanQuestion(question);

  // 分词并过滤停用词
  const words = cleaned.split(/\s+/).filter(w => w.length >= 2 && !STOP_WORDS.has(w));

  // 提取2-6字的中文词组
  const keywords = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (/[一-龥]{2,6}/.test(word)) {
      keywords.push(word);
    }
  }

  // 去重并限制数量
  return [...new Set(keywords)].slice(0, 5);
}

// ========== 流式问答主入口 ==========

/**
 * 完整的流式问答管道 — 三阶段智能检索 + LLM 流式输出
 *
 * 阶段 1: 规则/标签分析问题 → 生成采购垂域检索计划
 * 阶段 2: BM25 检索 + LLM 相关性验证（不相关则修正重试，最多 2 次）
 * 阶段 3: 向量重排序 + LLM 流式回答
 *
 * 产出 SSE 事件对象: { type: 'status'|'clauses'|'token'|'done', ... }
 */
export async function* answerQAStream(question, userContext = {}) {
  console.log('========== [Agent][Stream] Start ==========');
  const startTime = Date.now();
  const conversation = prepareConversationQuestion(question, userContext);
  const effectiveQuestion = conversation.effectiveQuestion;

  // ============================================================
  // 阶段 1: 规则/标签分析问题 → 生成检索计划
  // ============================================================
  yield { type: 'status', message: '正在分析您的采购需求…' };

  const analysis = await analyzePolicyQuestion(effectiveQuestion);
  analysis.conversation = {
    sessionId: conversation.sessionId,
    isClarificationTurn: conversation.isClarificationTurn,
    originalQuestion: conversation.originalQuestion,
    effectiveQuestion,
    previousState: conversation.previousState ? {
      status: conversation.previousState.status,
      originalQuestion: conversation.previousState.originalQuestion,
      effectiveQuestion: conversation.previousState.effectiveQuestion,
      missingFields: conversation.previousState.missingFields || []
    } : null
  };
  const { slots, ruleResult, navigation, retrievalPlan, questionRoute } = analysis;
  yield {
    type: 'analysis',
    slots,
    ruleResult,
    navigation: {
      anchors: (navigation.anchors || []).map(anchor => anchor.text || anchor).slice(0, 20),
      candidateCount: navigation.candidateDocIds?.length || 0,
      trace: navigation.trace || []
    }
  };

  if (questionRoute?.route === ROUTES.OFF_TOPIC) {
    const answer = generateOffTopicAnswer(questionRoute);
    yield { type: 'stream_start' };
    yield { type: 'token', content: answer };
    const clarificationState = updateConversationStateAfterAnswer(conversation.sessionId, question, effectiveQuestion, analysis);
    yield { type: 'done', sources: [], relatedQuestions: [], analysis, sessionId: conversation.sessionId, clarificationState };
    return;
  }

  const bm25 = await getBM25();
  if (!bm25) {
    yield { type: 'error', message: '法规条款数据尚未初始化，请先运行迁移脚本。' };
    return;
  }

  // 默认使用预制规则/标签检索计划；LLM 关键词扩展仅在显式开启时参与。
  const llmQuery = shouldUseLLMQueryExpansion()
    ? await analyzeQuestionWithLLM(effectiveQuestion)
    : effectiveQuestion;
  const searchQuery = buildSearchQuery(effectiveQuestion, llmQuery, ruleResult, navigation, retrievalPlan);
  const searchOptions = buildNavigationSearchOptions(navigation);
  console.log('[Agent] 最终检索关键词:', searchQuery);

  // ============================================================
  // 阶段 2: BM25 检索 + LLM 相关性验证（可重试 1 次）
  // ============================================================
  yield { type: 'status', message: '正在检索相关法规条款…' };

  let bm25Results = hasNavigationCandidates(navigation)
    ? bm25.search(searchQuery, 20, searchOptions)
    : bm25.search(searchQuery, 20);
  console.log(`[BM25] 查询 "${searchQuery}" 返回 ${bm25Results.length} 条结果`);
  if (bm25Results.length > 0) {
    console.log(`[BM25] top1: "${bm25Results[0].doc.text.substring(0, 60)}..." score=${bm25Results[0].score.toFixed(3)}`);
  }

  if (bm25Results.length === 0 && hasNavigationCandidates(navigation)) {
    console.log('[Agent] PageIndex 候选范围无结果，回退到全库 BM25 检索');
    bm25Results = bm25.search(searchQuery, 20);
  }

  // 如果未找到结果，尝试用原始问题
  if (bm25Results.length === 0 && searchQuery !== effectiveQuestion) {
    console.log('[Agent] 关键词检索无结果，回退到原始问题检索');
    bm25Results = bm25.search(effectiveQuestion, 15);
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
      let verification = await verifyRelevanceWithLLM(effectiveQuestion, bm25Results);

      if (!verification.relevant && verification.suggestedQuery && verification.suggestedQuery !== searchQuery) {
        console.log('[Agent] 检索结果不相关，使用新关键词重新检索:', verification.suggestedQuery);
        yield { type: 'status', message: '正在调整检索关键词…' };
        bm25Results = hasNavigationCandidates(navigation)
          ? bm25.search(verification.suggestedQuery, 20, searchOptions)
          : bm25.search(verification.suggestedQuery, 20);
        if (bm25Results.length === 0 && hasNavigationCandidates(navigation)) {
          bm25Results = bm25.search(verification.suggestedQuery, 20);
        }

        // 再做一次验证
        if (bm25Results.length > 0) {
          verification = await verifyRelevanceWithLLM(effectiveQuestion, bm25Results);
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
  const finalClauseCount = readPositiveIntEnv('QA_FINAL_CLAUSE_COUNT', DEFAULT_FINAL_CLAUSE_COUNT, {
    min: 1,
    max: 8
  });
  const finalContextSize = readPositiveIntEnv('QA_FINAL_CONTEXT_SIZE', DEFAULT_FINAL_CONTEXT_SIZE, {
    min: 4096,
    max: 32768
  });
  const policyRerankPoolSize = readPositiveIntEnv('QA_POLICY_RERANK_POOL_SIZE', DEFAULT_POLICY_RERANK_POOL_SIZE, {
    min: finalClauseCount,
    max: 30
  });
  let topResults = bm25Results.length > 0
    ? await rerankWithVector(effectiveQuestion, bm25Results, policyRerankPoolSize)
    : [];
  if (shouldSkipChunkFusionForDirectEvidence(effectiveQuestion, analysis, topResults)) {
    console.log('[HybridRetriever] skipped: direct national evidence already matched');
  } else {
    topResults = await enrichWithKnowledgeChunks(searchQuery || effectiveQuestion, topResults, {
      chunkLimit: policyRerankPoolSize,
      route: questionRoute?.route || ''
    });
  }
  const policyRankedResults = rerankWithPolicySignals(topResults, analysis);
  topResults = await rerankWithLLMEvidence(effectiveQuestion, policyRankedResults, analysis, finalClauseCount);
  if (topResults.length > 0) {
    console.log('[Agent] Top evidence after quality rerank:', JSON.stringify(topResults.map((r, i) => ({
      rank: i + 1,
      id: r.doc.id,
      title: r.doc.metadata.parentTitle || r.doc.metadata.title,
      clauseNumber: r.doc.metadata.clauseNumber,
      bm25Score: Number(r.score || 0).toFixed(1),
      policySignalScore: r.policySignalScore || 0,
      llmRerankScore: r.llmRerankScore || null
    }))));
  }

  const shouldUseDeterministicAnswer =
    !isSimplifiedWeKnoraMode() && (
      ruleResult?.decisionType === 'ambiguous_procurement_object' ||
      (questionRoute?.clarificationNeeded && [ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(questionRoute?.route)) ||
      (!questionRoute?.clarificationNeeded && [ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(questionRoute?.route) && ruleResult?.decisionType === 'procurement_method') ||
      (questionRoute?.route === ROUTES.POLICY_LOOKUP && slots?.flags?.urgent) ||
      (questionRoute?.route === ROUTES.SPECIAL_SCENARIO && isExpertHealthEvaluationScenario(effectiveQuestion)) ||
      (questionRoute?.route === ROUTES.SPECIAL_SCENARIO && isAwardNoticeIssueScenario(effectiveQuestion)) ||
      ([ROUTES.SPECIAL_SCENARIO, ROUTES.POLICY_LOOKUP].includes(questionRoute?.route) && !hasDirectEvidenceForRoute(analysis, topResults))
    );

  if (shouldUseDeterministicAnswer) {
    const deterministicAnswer = generateDeterministicAnswer(effectiveQuestion, analysis, topResults);
    console.log('[Agent] Deterministic answer used:', JSON.stringify({
      route: questionRoute?.route,
      decisionType: ruleResult?.decisionType,
      directEvidence: hasDirectEvidenceForRoute(analysis, topResults)
    }));

    const sources = topResults.map(r => ({
      id: r.doc.id,
      title: r.doc.metadata.title || '',
      category: r.doc.metadata.parentTitle || r.doc.metadata.title || '',
      relevance: r.hybridScore || r.score || 0,
      source: r.doc.metadata.regulationType || 'national',
      clauseNumber: r.doc.metadata.clauseNumber,
      chapter: r.doc.metadata.chapter
    }));

    yield { type: 'stream_start' };
    yield { type: 'token', content: deterministicAnswer };

    const responseTime = Date.now() - startTime;
    await saveQAHistory({
      question: effectiveQuestion,
      answer: deterministicAnswer,
      sources,
      agent_type: 'lawQAAgent',
      user_id: userContext.userId || null,
      session_id: userContext.sessionId || null,
      response_time: responseTime
    });

    const clarificationState = updateConversationStateAfterAnswer(conversation.sessionId, question, effectiveQuestion, analysis);
    yield { type: 'done', sources, relatedQuestions: [], analysis, sessionId: conversation.sessionId, clarificationState };
    return;
  }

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
  const evidencePack = buildEvidencePack(effectiveQuestion, topResults, analysis);
  const evidenceContextText = `Structured evidence pack:\n${summarizeEvidencePackForPrompt(evidencePack)}\n\n${contextText}`;
  const prompt = buildPrompt(effectiveQuestion, evidenceContextText || '（未找到直接相关的条款）', analysis, evidencePack);
  console.log('[Agent][Prompt] final answer prompt:', JSON.stringify({
    topResults: topResults.length,
    contextChars: contextText.length,
    promptChars: prompt.length
  }));

  // 流式调用 Ollama（无超时）
  yield { type: 'status', message: '正在生成回答…' };

  let answerTokens = [];
  yield { type: 'stream_start' };

  try {
    const bufferedTokens = [];
    for await (const token of callOllamaStream(prompt, finalContextSize, { signal: userContext.signal })) {
      bufferedTokens.push(token);
    }

    const generatedAnswer = bufferedTokens.join('');
    if (!hasCompleteAnswerShape(generatedAnswer)) {
      console.warn('[Agent][Stream] LLM 输出不完整，改用确定性兜底:', JSON.stringify({
        chars: generatedAnswer.length,
        sections: REQUIRED_ANSWER_SECTIONS.filter(section => generatedAnswer.includes(section))
      }));
      const fallbackAnswer = generateDeterministicAnswer(effectiveQuestion, analysis, topResults);
      answerTokens.push(fallbackAnswer);
      yield { type: 'token', content: fallbackAnswer };
    } else {
      const validation = await validateAnswerWithLLM(effectiveQuestion, generatedAnswer, evidencePack, analysis);
      answerTokens.push(validation.answer);
      yield { type: 'token', content: validation.answer };
    }
  } catch (e) {
    console.error('[Agent][Stream] Ollama 流式调用失败:', e.message);

    // fallback: 如果有条款，生成结构化回答
    if (topResults.length > 0) {
      const fallbackAnswer = generateDeterministicAnswer(effectiveQuestion, analysis, topResults);
      answerTokens.push(fallbackAnswer);
      yield { type: 'token', content: fallbackAnswer };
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

  // 记录问答历史
  const responseTime = Date.now() - startTime;
  const fullAnswer = answerTokens.join('');
  await saveQAHistory({
    question: effectiveQuestion,
    answer: fullAnswer,
    sources,
    agent_type: 'lawQAAgent',
    user_id: userContext.userId || null,
    session_id: userContext.sessionId || null,
    response_time: responseTime
  });

  // 生成相关问题推荐
  const relatedQuestions = await generateRelatedQuestions(effectiveQuestion, sources);

  const clarificationState = updateConversationStateAfterAnswer(conversation.sessionId, question, effectiveQuestion, analysis);
  yield { type: 'done', sources, relatedQuestions, analysis, sessionId: conversation.sessionId, clarificationState };
}

// ========== 非流式主入口（兼容旧调用）==========

export async function answerQA(question, userContext = {}) {
  console.log('========== [Agent] Law QA Start ==========');
  console.log('[Agent] Question:', question);
  
  const startTime = Date.now();
  const conversation = prepareConversationQuestion(question, userContext);
  const effectiveQuestion = conversation.effectiveQuestion;

  const analysis = await analyzePolicyQuestion(effectiveQuestion);
  analysis.conversation = {
    sessionId: conversation.sessionId,
    isClarificationTurn: conversation.isClarificationTurn,
    originalQuestion: conversation.originalQuestion,
    effectiveQuestion,
    previousState: conversation.previousState ? {
      status: conversation.previousState.status,
      originalQuestion: conversation.previousState.originalQuestion,
      effectiveQuestion: conversation.previousState.effectiveQuestion,
      missingFields: conversation.previousState.missingFields || []
    } : null
  };
  const { ruleResult, navigation, retrievalPlan, questionRoute } = analysis;

  if (questionRoute?.route === ROUTES.OFF_TOPIC) {
    const clarificationState = updateConversationStateAfterAnswer(conversation.sessionId, question, effectiveQuestion, analysis);
    return {
      answer: generateOffTopicAnswer(questionRoute),
      sources: [],
      relatedQuestions: [],
      meta: {
        keywords: [],
        clauseCount: 0,
        usedFallback: true,
        elapsedMs: Date.now() - startTime,
        model: 'router',
        analysis,
        sessionId: conversation.sessionId,
        clarificationState
      }
    };
  }

  // 1. 规则/标签分析问题 → 生成检索计划
  const cleaned = cleanQuestion(effectiveQuestion);
  const llmQuery = shouldUseLLMQueryExpansion()
    ? await analyzeQuestionWithLLM(effectiveQuestion)
    : effectiveQuestion;
  const searchQuery = buildSearchQuery(effectiveQuestion, llmQuery, ruleResult, navigation, retrievalPlan);
  const searchOptions = buildNavigationSearchOptions(navigation);
  console.log('[Agent] 最终检索关键词:', searchQuery);

  // 2. BM25 检索
  const bm25 = await getBM25();
  if (!bm25) {
    return {
      answer: '系统提示：法规条款数据尚未初始化。请先运行 `node backend/scripts/migrate_clauses.mjs` 迁移现有法规数据，或重新导入法规。',
      sources: [],
      meta: { error: 'no_clause_data' }
    };
  }

  let bm25Results = hasNavigationCandidates(navigation)
    ? bm25.search(searchQuery, 20, searchOptions)
    : bm25.search(searchQuery, 20);
  console.log(`[Agent] BM25 检索到 ${bm25Results.length} 条相关条款 (查询: ${searchQuery.substring(0, 60)})`);

  if (bm25Results.length === 0 && hasNavigationCandidates(navigation)) {
    console.log('[Agent] PageIndex 候选范围无结果，回退到全库 BM25 检索');
    bm25Results = bm25.search(searchQuery, 20);
  }

  // 回退到原始问题
  if (bm25Results.length === 0 && searchQuery !== effectiveQuestion) {
    console.log('[Agent] LLM 关键词检索无结果，回退到原始问题');
    bm25Results = bm25.search(effectiveQuestion, 15);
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
      const verification = await verifyRelevanceWithLLM(effectiveQuestion, finalResults);
      if (!verification.relevant && verification.suggestedQuery && verification.suggestedQuery !== searchQuery) {
        console.log('[Agent] 结果不相关，用修正关键词重搜:', verification.suggestedQuery);
        finalResults = hasNavigationCandidates(navigation)
          ? bm25.search(verification.suggestedQuery, 20, searchOptions)
          : bm25.search(verification.suggestedQuery, 20);
        if (finalResults.length === 0 && hasNavigationCandidates(navigation)) {
          finalResults = bm25.search(verification.suggestedQuery, 20);
        }
      }
    }
  }

  // 4. 向量重排序
  const finalClauseCount = readPositiveIntEnv('QA_FINAL_CLAUSE_COUNT', DEFAULT_FINAL_CLAUSE_COUNT, {
    min: 1,
    max: 8
  });
  const policyRerankPoolSize = readPositiveIntEnv('QA_POLICY_RERANK_POOL_SIZE', DEFAULT_POLICY_RERANK_POOL_SIZE, {
    min: finalClauseCount,
    max: 30
  });
  let topResults;
  if (finalResults.length > 0) {
    topResults = await rerankWithVector(effectiveQuestion, finalResults, policyRerankPoolSize);
  } else {
    topResults = [];
  }
  if (shouldSkipChunkFusionForDirectEvidence(effectiveQuestion, analysis, topResults)) {
    console.log('[HybridRetriever] skipped: direct national evidence already matched');
  } else {
    topResults = await enrichWithKnowledgeChunks(searchQuery || effectiveQuestion, topResults, {
      chunkLimit: policyRerankPoolSize,
      route: questionRoute?.route || ''
    });
  }
  const policyRankedResults = rerankWithPolicySignals(topResults, analysis);
  topResults = await rerankWithLLMEvidence(effectiveQuestion, policyRankedResults, analysis, finalClauseCount);
  if (topResults.length > 0) {
    console.log('[Agent] Top evidence after quality rerank:', JSON.stringify(topResults.map((r, i) => ({
      rank: i + 1,
      id: r.doc.id,
      title: r.doc.metadata.parentTitle || r.doc.metadata.title,
      clauseNumber: r.doc.metadata.clauseNumber,
      bm25Score: Number(r.score || 0).toFixed(1),
      policySignalScore: r.policySignalScore || 0,
      llmRerankScore: r.llmRerankScore || null
    }))));
  }

  const shouldUseDeterministicAnswer =
    !isSimplifiedWeKnoraMode() && (
      ruleResult?.decisionType === 'ambiguous_procurement_object' ||
      (questionRoute?.clarificationNeeded && [ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(questionRoute?.route)) ||
      (!questionRoute?.clarificationNeeded && [ROUTES.METHOD_DECISION, ROUTES.PROCESS_GUIDANCE].includes(questionRoute?.route) && ruleResult?.decisionType === 'procurement_method') ||
      (questionRoute?.route === ROUTES.POLICY_LOOKUP && analysis.slots?.flags?.urgent) ||
      (questionRoute?.route === ROUTES.SPECIAL_SCENARIO && isExpertHealthEvaluationScenario(effectiveQuestion)) ||
      (questionRoute?.route === ROUTES.SPECIAL_SCENARIO && isAwardNoticeIssueScenario(effectiveQuestion)) ||
      ([ROUTES.SPECIAL_SCENARIO, ROUTES.POLICY_LOOKUP].includes(questionRoute?.route) && !hasDirectEvidenceForRoute(analysis, topResults))
    );

  // 5. 构建上下文
  const contextText = formatClauseContext(topResults);

  // 6. 构建 Prompt
  const evidencePack = buildEvidencePack(effectiveQuestion, topResults, analysis);
  const evidenceContextText = `Structured evidence pack:\n${summarizeEvidencePackForPrompt(evidencePack)}\n\n${contextText}`;
  const prompt = buildPrompt(effectiveQuestion, evidenceContextText || '（未找到直接相关的条款）', analysis, evidencePack);
  console.log('[Agent][Prompt] final answer prompt:', JSON.stringify({
    topResults: topResults.length,
    contextChars: contextText.length,
    promptChars: prompt.length
  }));

  // 7. 调用 Ollama
  let answer;
  let usedFallback = false;

  if (shouldUseDeterministicAnswer) {
    answer = generateDeterministicAnswer(effectiveQuestion, analysis, topResults);
    usedFallback = true;
  } else {
    try {
    answer = await callOllama(prompt);
    if (!hasCompleteAnswerShape(answer)) {
      console.warn('[Agent] LLM 输出不完整，改用确定性兜底:', JSON.stringify({ chars: answer.length }));
      answer = generateDeterministicAnswer(effectiveQuestion, analysis, topResults);
      usedFallback = true;
    } else {
      const validation = await validateAnswerWithLLM(effectiveQuestion, answer, evidencePack, analysis);
      answer = validation.answer;
    }
  } catch (e) {
    console.error('[Agent] Ollama 调用失败:', e.message);
    usedFallback = true;

    if (topResults.length > 0) {
      answer = generateDeterministicAnswer(effectiveQuestion, analysis, topResults);
    } else {
      answer = `抱歉，暂时无法获取回答。技术提示：${e.message}`;
    }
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

  // 记录问答历史
  await saveQAHistory({
    question: effectiveQuestion,
    answer,
    sources,
    agent_type: 'lawQAAgent',
    user_id: userContext.userId || null,
    session_id: userContext.sessionId || null,
    response_time: elapsed
  });

  // 生成相关问题推荐
  const relatedQuestions = await generateRelatedQuestions(effectiveQuestion, sources);
  const clarificationState = updateConversationStateAfterAnswer(conversation.sessionId, question, effectiveQuestion, analysis);

  return {
    answer,
    sources,
    relatedQuestions,
    meta: {
      keywords: cleaned.split(/\s+/).filter(Boolean),
      clauseCount: finalResults.length,
      usedFallback,
      elapsedMs: elapsed,
      model: process.env.LLM_MODEL || 'qwen3.6:27b',
      analysis,
      sessionId: conversation.sessionId,
      clarificationState
    }
  };
}

export const __testables = {
  findProcurementThresholdEvidence,
  generateAwardNoticeIssueAnswer,
  generateMethodDecisionAnswer,
  getComparableRetrievalScore,
  rerankWithPolicySignals
};

export { answerQA as lawQAAgent, refreshBM25Index, getBM25IndexStatus, debouncedRefreshBM25Index };
export default answerQA;
