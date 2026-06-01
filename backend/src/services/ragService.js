/**
 * 增强版 RAG 服务 - 支持向量检索、优先级排序、条款级引用标注
 * 
 * 离线环境：使用 Ollama 的 embedding 接口做语义检索
 * ChromaDB 用于本地向量存储（完全离线）
 */

import { getPool } from '../models/mysqlModel.js';

function isInternalProvider() {
  return process.env.LLM_PROVIDER === 'internal';
}

function getInternalApiType() {
  return process.env.LLM_INTERNAL_API_TYPE || 'ollama-compatible';
}

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function openAIEndpoint(baseUrl, path) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  if (normalized.endsWith(path)) return normalized;
  return `${normalized}${path}`;
}

function getEmbeddingInputLimit() {
  const configured = Number(process.env.KB_EMBED_INPUT_LIMIT || process.env.LLM_EMBED_INPUT_LIMIT || 900);
  if (!Number.isFinite(configured)) return 900;
  return Math.max(200, Math.min(configured, 2000));
}

function internalHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.LLM_INTERNAL_API_KEY) {
    headers.Authorization = `Bearer ${process.env.LLM_INTERNAL_API_KEY}`;
  }
  return headers;
}

const stopWords = new Set([
  '的', '了', '是', '在', '和', '与', '或', '及', '等', '于',
  '对', '为', '以', '从', '到', '被', '由', '此', '这', '那',
  '有', '没有', '可以', '应该', '必须',
  '按照', '根据', '依据', '关于', '对于', '遵照',
  '什么', '哪些', '应当', '包括', '主要',
  '人员', '情况', '记录', '内容', '要求', '问题', '规定', '办法',
  '应当编写', '应当编', '当编写', '编写协', '协商情', '情况记', '况记录',
  '主要内容', '主要内', '容包括', '购人员', '人员应当'
]);

const extractKeywords = (text) => {
  if (!text) return [];
  
  // 策略：先匹配长词组（4-6字），再匹配短词组（2-3字）
  // 然后去重并过滤
  
  const allMatches = [];
  
  // 长词组：4-6字（优先级高）
  const longWords = text.match(/[\u4e00-\u9fa5]{4,6}/g) || [];
  allMatches.push(...longWords);
  
  // 短词组：2-3字
  const shortWords = text.match(/[\u4e00-\u9fa5]{2,3}/g) || [];
  allMatches.push(...shortWords);
  
  // 过滤：
  // 1. 去掉纯停用词
  // 2. 如果包含停用词片段（如"购人员"），也去掉
  // 3. 去重
  
  const validKeywords = [];
  const seen = new Set();
  
  for (const word of allMatches) {
    if (seen.has(word)) continue;
    if (stopWords.has(word)) continue;
    // 检查是否包含明显的无意义组合（包含"应当"、"编写"等词的后半部分）
    const hasStopFragment = ['人员应', '员应当', '购人员', '人员应', '编写协', '协商情', '情况记', '况记录', '主要内', '容包括', '源采购'].some(f => word.includes(f));
    if (hasStopFragment) continue;
    
    seen.add(word);
    validKeywords.push(word);
  }
  
  console.log('[extractKeywords] input:', text.substring(0, 50));
  console.log('[extractKeywords] output:', validKeywords);
  
  return validKeywords;
};

export const ragService = {
  /**
   * 初始化向量存储（ChromaDB）
   */
  async init() {
    console.log('✅ 增强RAG服务已就绪');
  },

  // ========== 向量索引（离线模式）==========
  
  /**
   * 文本向量化（调用 Ollama 本地 embedding）
   * 需确保目标机安装了 nomic-embed-text 或 e5-mistral 模型
   */
  async embedText(text) {
    const apiUrl = process.env.LLM_API_URL || 'http://localhost:11434';
    const embedModel = process.env.LLM_EMBED_MODEL || 'nomic-embed-text';
    const embedPrompt = String(text || '').substring(0, getEmbeddingInputLimit());
    
    try {
      if (isInternalProvider() && getInternalApiType() === 'openai-compatible') {
        const internalApiUrl = process.env.LLM_INTERNAL_API_URL || apiUrl;
        const response = await fetch(openAIEndpoint(internalApiUrl, '/embeddings'), {
          method: 'POST',
          headers: internalHeaders(),
          body: JSON.stringify({
            model: process.env.LLM_INTERNAL_EMBED_MODEL || embedModel,
            input: embedPrompt
          })
        });

        if (!response.ok) throw new Error(`Embedding API error: ${response.status}`);
        const data = await response.json();
        return data?.data?.[0]?.embedding || data?.embedding || null;
      }

      const ollamaApiUrl = isInternalProvider() ? (process.env.LLM_INTERNAL_API_URL || apiUrl) : apiUrl;
      const normalizedOllamaUrl = normalizeBaseUrl(ollamaApiUrl);
      let response = await fetch(`${normalizedOllamaUrl}/api/embeddings`, {
        method: 'POST',
        headers: isInternalProvider() ? internalHeaders() : { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: embedModel,
          prompt: embedPrompt // Ollama embedding 有长度限制
        })
      });

      if (!response.ok && response.status === 404) {
        response = await fetch(`${normalizedOllamaUrl}/api/embed`, {
          method: 'POST',
          headers: isInternalProvider() ? internalHeaders() : { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: embedModel,
            input: embedPrompt
          })
        });
      }
      
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`Embedding API error: ${response.status} ${body.substring(0, 160)}`);
      }
      const data = await response.json();
      return data.embedding || data.embeddings?.[0] || null;
    } catch (e) {
      console.error('Embedding失败，fallback到关键词模式:', e.message);
      return null; // fallback
    }
  },

  /**
   * 检索法规（语义 + 关键词混合，按优先级重排序）
   */
  async semanticSearch(query, options = {}) {
    const { nResults = 8, category = null } = options;
    const pool = await getPool();
    
    let sql = `SELECT r.*, 
                      CASE r.regulation_type 
                        WHEN 'national' THEN 1 
                        WHEN 'internal' THEN 2 + COALESCE(r.internal_level, 4)
                        ELSE 5 
                      END as hierarchy_rank
               FROM regulations r
               WHERE r.status = 'active'`;
    const params = [];
    
    if (category) {
      sql += ` AND r.category = ?`;
      params.push(category);
    }
    
    const [rows] = await pool.execute(sql, params);
    
    const queryKeywords = extractKeywords(query);
    console.log('[semanticSearch] query:', query);
    console.log('[semanticSearch] queryKeywords:', queryKeywords);
    
    const scored = rows.map(reg => {
      let keywordScore = 0;
      const titleLower = (reg.title || '').toLowerCase();
      const contentLower = (reg.content || '').toLowerCase();
      
      // 标题匹配得分
      for (const kw of queryKeywords) {
        const titleCount = (titleLower.match(new RegExp(kw, 'g')) || []).length;
        const contentCount = (contentLower.match(new RegExp(kw, 'g')) || []).length;
        keywordScore += titleCount * 15 + contentCount * 3;
      }
      
      // 语义重叠得分
      const regKeywords = extractKeywords(reg.content);
      const overlap = queryKeywords.filter(k => regKeywords.includes(k)).length;
      const semanticScore = queryKeywords.length > 0 ? overlap / queryKeywords.length : 0;
      
      // 层级优先级
      const hierarchyRank = reg.hierarchy_rank || 5;
      
      // 综合得分
      const relevanceScore = keywordScore * 0.4 + semanticScore * 0.6;
      const priorityFactor = 1 - (hierarchyRank / 10);
      const finalScore = relevanceScore * 0.6 + priorityFactor * 0.4;
      
      // 提取相关条款作为摘要
      const clauses = this.extractRelevantClauses(reg.content, queryKeywords);
      
      return {
        id: reg.id,
        title: reg.title,
        content: reg.content,
        content_summary: clauses.join('\n\n').substring(0, 2000), // 只取相关条款摘要
        category: reg.category,
        regulation_type: reg.regulation_type,
        internal_level: reg.internal_level,
        hierarchy_rank: reg.hierarchy_rank,
        relevance: finalScore,
        keyword_score: keywordScore,
        semantic_score: semanticScore
      };
    });
    
    scored.sort((a, b) => b.relevance - a.relevance);
    
    const topWithScores = scored.slice(0, 10);
    console.log('[semanticSearch] top results:', topWithScores.map(r => ({ 
      title: r.title, 
      relevance: r.relevance.toFixed(3), 
      keyword_score: r.keyword_score.toFixed(3), 
      semantic_score: r.semantic_score.toFixed(3),
      summary_length: r.content_summary.length
    })));
    
    const unique = [];
    const seen = new Set();
    for (const r of scored) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        unique.push(r);
      }
      if (unique.length >= nResults) break;
    }
    
    return { results: unique };
  },

  /**
   * 知识库检索（RAG）- 对接 knowledge_base 表的树状知识库
   * 法规导入后，QA 应优先使用此方法
   */
  async searchKnowledgeBase(query, options = {}) {
    const { nResults = 5, procurementType = null } = options;
    const pool = await getPool();

    // 获取知识库条目
    let sql = `SELECT id, question as title, answer as content, category, parent_id, level,
                      procurement_type, keywords, char_count
               FROM knowledge_base
               WHERE import_session IS NOT NULL`;
    const params = [];

    if (procurementType) {
      sql += ` AND (procurement_type = ? OR procurement_type = 'all')`;
      params.push(procurementType);
    }

    const [rows] = await pool.execute(sql, params);

    if (rows.length === 0) {
      return { results: [], treeContext: null };
    }

    // 提取查询关键词
    const queryKeywords = extractKeywords(query);
    const queryLower = query.toLowerCase();

    // 构建树（用于获取父节点标题）
    const nodeMap = new Map();
    for (const r of rows) {
      nodeMap.set(r.id, { ...r, children: [] });
    }
    const roots = [];
    for (const n of nodeMap.values()) {
      if (n.parent_id && nodeMap.has(n.parent_id)) {
        nodeMap.get(n.parent_id).children.push(n);
      } else {
        roots.push(n);
      }
    }

    // 计算每条记录的匹配分数
    const scored = rows.map(entry => {
      const text = ((entry.title || '') + ' ' + (entry.content || '') + ' ' + (entry.category || '')).toLowerCase();
      const titleLower = (entry.title || '').toLowerCase();

      let keywordScore = 0;
      for (const kw of queryKeywords) {
        if (titleLower.includes(kw)) keywordScore += 15;
        if (text.includes(kw)) keywordScore += 3;
      }
      keywordScore /= (queryKeywords.length || 1);

      // 相似度：查询词在条目中的覆盖率
      const entryKeywords = extractKeywords(entry.content || '');
      const overlap = queryKeywords.filter(k => entryKeywords.includes(k)).length;
      const semanticScore = overlap / (queryKeywords.length || 1);

      // 层级加权：层级越浅（level小）越重要，但差距不大
      const levelFactor = Math.max(0.5, 1 - (entry.level || 0) * 0.05);

      // 综合分数
      const relevanceScore = keywordScore * 0.4 + semanticScore * 0.6;
      const finalScore = relevanceScore * levelFactor;

      // 获取父节点路径
      const path = [];
      let node = entry;
      while (node.parent_id && nodeMap.has(node.parent_id)) {
        node = nodeMap.get(node.parent_id);
        path.unshift(node.title);
      }

      return {
        id: entry.id,
        title: entry.title,
        content: entry.content,
        category: entry.category,
        level: entry.level,
        path,
        relevance: finalScore,
        keyword_score: keywordScore,
        semantic_score: semanticScore
      };
    });

    // 排序
    scored.sort((a, b) => b.relevance - a.relevance);

    const unique = [];
    const seen = new Set();
    for (const r of scored) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        unique.push(r);
      }
      if (unique.length >= nResults) break;
    }

    return { results: unique, treeContext: roots };
  },

  /**
   * 检索并提取相关条款（支持引用标注）
   */
  async retrieveWithCitations(question, options = {}) {
    const { nResults = 8 } = options;
    const searchResults = await this.semanticSearch(question, { nResults });
    
    const citations = [];
    
    for (const reg of searchResults.results) {
      const clauses = this.splitIntoClauses(reg.content);
      const relevantClauses = this.findRelevantClauses(question, clauses);
      
      for (const clause of relevantClauses) {
        const regTypeLabel = reg.regulation_type === 'internal' ? `内部${reg.internal_level || ''}级` : '国家';
        citations.push({
          id: reg.id,
          title: reg.title,
          hierarchy: regTypeLabel,
          priority_level: reg.hierarchy_rank || 5,
          clause_text: clause.text,
          clause_index: clause.index,
          relevance: reg.relevance,
          source_ref: `第${clause.index}条`,
          full_ref: `【${regTypeLabel}《${reg.title}》第${clause.index}条】`,
          priority_note: `${regTypeLabel}法规`
        });
      }
    }
    
    citations.sort((a, b) => {
      const priorityDiff = a.priority_level - b.priority_level;
      if (Math.abs(priorityDiff) > 1) return priorityDiff;
      return b.relevance - a.relevance;
    });
    
    return citations;
  },

  /**
   * 将法规内容拆分成条款列表
   */
  splitIntoClauses(content) {
    if (!content) return [];
    // 按"第X条"分割
    const parts = content.split(/(?=第[一二三四五六七八九十百零\d]+[条章节])/);
    return parts.map((text, idx) => ({
      text: text.trim(),
      index: idx + 1
    })).filter(p => p.text.length > 20); // 过滤太短的片段
  },

  /**
   * 找出与问题相关的条款
   */
  findRelevantClauses(question, clauses) {
    const qKeywords = extractKeywords(question);
    
    return clauses.map(clause => {
      let score = 0;
      const clauseText = clause.text.toLowerCase();
      
      for (const kw of qKeywords) {
        if (clauseText.includes(kw)) score += 1;
      }
      
      return { ...clause, score };
    })
    .filter(c => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3); // 每条法规最多取3个相关条款
  },

  /**
   * 提取与关键词相关的条款摘要（简化版，用于检索上下文）
   */
  extractRelevantClauses(content, keywords) {
    if (!content || !keywords.length) return [];
    
    // 按"第X条"分割，确保完整捕获每条的内容
    // 使用更精确的正则：匹配"第" + 中文数字/阿拉伯数字 + "条"
    const clauses = content.split(/(?=第[一二三四五六七八九十零百\d]+[条])/);
    
    const relevant = clauses
      .map(text => {
        let score = 0;
        const textLower = text.toLowerCase();
        for (const kw of keywords) {
          const count = (textLower.match(new RegExp(kw, 'g')) || []).length;
          score += count;
        }
        return { text: text.trim(), score };
      })
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score);
    
    // 返回前2条最相关的条款（确保完整）
    return relevant.slice(0, 2).map(c => c.text);
  },

  /**
   * 构建问答 Prompt（带引用标注格式）
   */
  buildPrompt(question, contextText, contextData = {}, citations = []) {
    let citationContext = '';
    if (citations.length > 0) {
      citationContext = citations.map(c =>
        `${c.full_ref}\n${c.clause_text.substring(0, 200)}`
      ).join('\n\n');
    } else {
      citationContext = contextText;
    }

    return `你是政府采购政策助手，请严格基于下方参考法规回答用户问题。

【用户问题】
${question}

【参考法规】
${citationContext}

【回答格式要求】
1. 直接回答问题，不要说"根据参考法规"之类的话
2. 必须展开引用法规中的具体条款内容（如"（一）...（二）...（三）..."）
3. 不要把"具体内容应参考XXX"作为回答，必须把条款内容完整列出
4. 每条引用后标注：📌【来源：《法规名称》】
5. 如果参考法规不足以回答，说明需要查阅哪些法规`.trim();
  },

  /**
   * 问答（增强版：返回带条款级引用的答案）
   */
  async questionAnswer(question, context = {}) {
    const citations = await this.retrieveWithCitations(question, { nResults: 8 });
    
    const contextText = citations.map(c => c.clause_text).join('\n\n');
    const prompt = this.buildPrompt(question, contextText, context, citations);
    
    const answer = await this.callLLM(prompt);
    
    return {
      answer: typeof answer === 'string' ? answer : answer.message,
      citations: citations.slice(0, 5), // 最多5条核心引用
      metadata: {
        total_citations: citations.length,
        top_regulation: citations[0] ? {
          title: citations[0].title,
          hierarchy: citations[0].hierarchy,
          clause: citations[0].clause_index
        } : null
      }
    };
  },

  /**
   * 调用 LLM（Ollama 离线模式）
   */
  async callLLM(prompt, options = {}) {
    const llmEnabled = process.env.LLM_ENABLED === 'true';
    
    if (!llmEnabled) {
      return {
        type: 'retrieval-only',
        message: '当前为演示模式，LLM 未启用',
        note: '请配置 LLM API 以启用智能生成'
      };
    }
    
    const apiUrl = process.env.LLM_API_URL || 'http://localhost:11434';
    const model = options.model || process.env.LLM_MODEL || 'qwen2.5:7b';
    const maxTokens = options.max_tokens || 4096;
    const temperature = options.temperature !== undefined ? options.temperature : 0.3;
    
    // 打印实际发送的Prompt前500字符用于调试
    console.log('[LLM] Sending prompt (first 500 chars):');
    console.log(prompt.substring(0, 500));
    console.log('[LLM] Model:', model);
    console.log('[LLM] API URL:', apiUrl);
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 180000); // 3分钟超时
      
      const requestBody = {
        model: model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        options: {
          num_ctx: parseInt(process.env.LLM_NUM_CTX) || 32768,  // 增大上下文窗口
          temperature: temperature,
          num_predict: maxTokens
        }
      };
      
      console.log('[LLM] Request body preview:', JSON.stringify(requestBody).substring(0, 200));

      if (isInternalProvider() && getInternalApiType() === 'openai-compatible') {
        const internalApiUrl = process.env.LLM_INTERNAL_API_URL || apiUrl;
        const response = await fetch(openAIEndpoint(internalApiUrl, '/chat/completions'), {
          method: 'POST',
          headers: internalHeaders(),
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            stream: false,
            temperature,
            max_tokens: maxTokens
          }),
          signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (!response.ok) throw new Error(`LLM API error: ${response.status}`);
        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || '';
        console.log('[LLM] Internal API response received:', content ? 'OK' : 'Empty');
        return content || 'LLM杩斿洖涓虹┖';
      }
      
      const ollamaApiUrl = isInternalProvider() ? (process.env.LLM_INTERNAL_API_URL || apiUrl) : apiUrl;
      const response = await fetch(`${normalizeBaseUrl(ollamaApiUrl)}/api/chat`, {
        method: 'POST',
        headers: isInternalProvider() ? internalHeaders() : { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) throw new Error(`LLM API error: ${response.status}`);
      const data = await response.json();
      console.log('[LLM] Response received:', data.message?.content ? 'OK' : 'Empty');
      console.log('[LLM] Response (first 300 chars):', (data.message?.content || '').substring(0, 300));
      return data.message?.content || data.response || 'LLM返回为空';
    } catch (error) {
      if (error.name === 'AbortError') {
        console.error(`LLM call timeout after 180s for model ${model}`);
        return { error: 'LLM 请求超时（3分钟），Ollama响应过慢，请检查模型是否已加载' };
      }
      console.error('LLM call failed:', error);
      return { error: `LLM 服务暂时不可用: ${error.message}` };
    }
  }
};

export default ragService;
