/**
 * 情形相似度评分服务
 * 
 * 核心逻辑：
 * 1. 计算用户描述与法规条文的语义相似度
 * 2. 结合层级权重 + 情形相似度计算综合优先级
 * 3. 高相似度法规需要反向检查上位法
 */
import { getPool } from '../models/mysqlModel.js';

// 情形相似度阈值：超过此值认为是"高度相关"法规，可进入候选优先区
const SIMILARITY_THRESHOLD = 0.65;

// 层级权重（数字越小优先级越高）
const HIERARCHY_WEIGHT = {
  '国家法律': 1,
  '行政法规': 2,
  '部门规章': 3,
  '地方性法规': 4,
  '内部制度': 5,
  // 英文兼容
  'national_law': 1,
  'admin_regulation': 2,
  'dept_rule': 3,
  'local_regulation': 4,
  'internal': 5
};

// 上位法检查映射（哪些层级是"上位"）
const UPPER_LEVELS = {
  '国家法律': [],
  '行政法规': ['国家法律'],
  '部门规章': ['国家法律', '行政法规'],
  '地方性法规': ['国家法律', '行政法规'],
  '内部制度': ['国家法律', '行政法规', '部门规章', '地方性法规']
};

// 层级名称中英文映射
const HIERARCHY_CN_EN = {
  '国家法律': 'national_law',
  '行政法规': 'admin_regulation',
  '部门规章': 'dept_rule',
  '地方性法规': 'local_regulation',
  '内部制度': 'internal'
};

export const situationScorer = {
  /**
   * 计算用户查询与法规的相似度
   * 使用关键词重叠 + 语义向量（如果可用）+ LLM判断
   * @param {string} query - 用户描述的情形
   * @param {Object} regulation - 法规对象 { title, content, hierarchy, tags }
   * @returns {Object} { score: 0-1, method: 'keyword'|'vector'|'llm', details: {} }
   */
  async scoreRegulation(query, regulation) {
    const keywordScore = this.keywordSimilarity(query, regulation);
    
    let vectorScore = null;
    let llmScore = null;

    // 尝试向量相似度
    try {
      vectorScore = await this.vectorSimilarity(query, regulation);
    } catch (e) {
      // 向量服务不可用时跳过
    }

    // 如果有关键词得分但向量失败，用LLM深度判断
    if (keywordScore > 0.3 && !vectorScore) {
      try {
        llmScore = await this.llmSimilarity(query, regulation);
      } catch (e) {
        // LLM也不可用时，信任关键词得分
      }
    }

    // 综合得分：优先信任向量 > LLM > 关键词
    let finalScore;
    let method;
    if (vectorScore !== null) {
      finalScore = vectorScore;
      method = 'vector';
    } else if (llmScore !== null) {
      finalScore = llmScore;
      method = 'llm';
    } else {
      finalScore = keywordScore;
      method = 'keyword';
    }

    return {
      score: Math.round(finalScore * 100) / 100,
      method,
      details: {
        keyword: keywordScore,
        vector: vectorScore,
        llm: llmScore
      }
    };
  },

  /**
   * 关键词相似度（快速计算，无需API）
   */
  keywordSimilarity(query, regulation) {
    const queryWords = this.extractKeywords(query);
    const regWords = this.extractKeywords(
      (regulation.title || '') + ' ' + (regulation.content || '') + ' ' + (regulation.tags || '')
    );

    if (queryWords.length === 0 || regWords.length === 0) return 0;

    // 计算重叠度
    const intersection = queryWords.filter(w => regWords.includes(w));
    const union = [...new Set([...queryWords, ...regWords])];
    
    // Jaccard相似度
    const jaccard = intersection.length / union.length;
    
    // 考虑query词在reg中的覆盖率
    const coverage = intersection.length / queryWords.length;
    
    // 综合得分：覆盖率权重0.6 + Jaccard权重0.4
    return Math.round((coverage * 0.6 + jaccard * 0.4) * 100) / 100;
  },

  /**
   * 提取中文关键词（2字及以上词汇）
   */
  extractKeywords(text) {
    if (!text) return [];
    // 提取连续中文字符
    const chinese = (text.match(/[\u4e00-\u9fa5]{2,}/g) || []);
    // 提取英文单词
    const english = (text.match(/[a-zA-Z]{3,}/g) || []).map(w => w.toLowerCase());
    return [...new Set([...chinese, ...english])];
  },

  /**
   * 向量相似度（通过Ollama嵌入计算）
   */
  async vectorSimilarity(query, regulation) {
    const { ragService } = await import('./ragService.js');
    
    // 生成query的向量
    const queryVec = await ragService.embedText(query);
    // 生成法规内容的向量（标题 + 前1000字）
    const regText = ((regulation.title || '') + ' ' + (regulation.content || '')).substring(0, 1000);
    const regVec = await ragService.embedText(regText);

    // 余弦相似度
    const similarity = this.cosineSimilarity(queryVec, regVec);
    return similarity;
  },

  /**
   * 计算余弦相似度
   */
  cosineSimilarity(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0, normA = 0, normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    if (denom === 0) return 0;
    // 余弦相似度范围是[-1, 1]，转到[0, 1]
    return Math.round(((dot / denom) + 1) / 2 * 100) / 100;
  },

  /**
   * LLM判断相似度（当向量服务不可用时）
   */
  async llmSimilarity(query, regulation) {
    const { ragService } = await import('./ragService.js');
    
    const regText = ((regulation.title || '') + '\n' + (regulation.content || '')).substring(0, 800);
    const prompt = `你是一个法规匹配专家。请判断以下用户情形描述与法规的匹配程度。

【用户情形】：${query}

【法规标题】：${regulation.title}
【法规内容摘要】：${regText}

请从以下维度打分（0-100分）：
1. 主题相关度：用户情形是否属于该法规的管辖范围
2. 情形匹配度：用户描述的具体情形（如金额范围、主体类型、采购方式等）是否在该法规中有明确规定
3. 适用性：该法规的规定是否可以直接应用于用户情形

输出JSON：
{
  "total_score": 0-100,
  "theme_relevance": 0-100,
  "situation_match": 0-100,
  "applicability": 0-100,
  "reasoning": "简要说明打分理由（50字内）"
}`;

    const result = await ragService.callLLM(prompt);
    const text = typeof result === 'string' ? result : result.message;
    
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return parsed.total_score / 100; // 转为0-1
    }
    return null;
  },

  /**
   * 批量计算法规优先级（综合情形相似度 + 层级权重）
   * 
   * @param {string} query - 用户情形描述
   * @param {Array} regulations - 法规列表
   * @param {Object} options - { skipBelowScore: 0.3, includeUpperLawCheck: true }
   * @returns {Array} 排序后的法规列表，每条带优先级得分和说明
   */
  async computeRegulationPriority(query, regulations, options = {}) {
    const {
      skipBelowScore = 0.2,  // 跳过情形相似度过低的法规
      includeUpperLawCheck = true  // 是否检查上位法
    } = options;

    // Step 1: 计算每条法规的情形相似度
    const scored = [];
    for (const reg of regulations) {
      const simResult = await this.scoreRegulation(query, reg);
      const hierarchyWeight = HIERARCHY_WEIGHT[reg.hierarchy] || 5;
      
      // 综合得分算法：
      // 情形相似度占主导（60%），层级权重辅助（40%）
      // 这样高度相关的下位法可以超越一般上法
      const compositeScore = simResult.score * 0.6 + (1 / hierarchyWeight) * 0.4;
      
      scored.push({
        ...reg,
        situation_score: simResult.score,
        situation_method: simResult.method,
        hierarchy_weight: hierarchyWeight,
        composite_score: Math.round(compositeScore * 100) / 100,
        is_highly_relevant: simResult.score >= SIMILARITY_THRESHOLD,
        priority_tier: this.getPriorityTier(simResult.score, hierarchyWeight)
      });
    }

    // Step 2: 按综合得分排序
    scored.sort((a, b) => b.composite_score - a.composite_score);

    // Step 3: 高相关法规需要反向检查上位法
    if (includeUpperLawCheck) {
      for (const reg of scored) {
        if (reg.is_highly_relevant) {
          const upperLawResult = await this.checkUpperLaws(reg, regulations, query);
          reg.upper_law_check = upperLawResult;
        }
      }
    }

    // Step 4: 过滤掉情形完全不相关的
    return scored.filter(r => r.situation_score >= skipBelowScore);
  },

  /**
   * 获取优先级层级描述
   */
  getPriorityTier(situationScore, hierarchyWeight) {
    // 高情形相似 + 高层级 = 一级优先（直接适用）
    if (situationScore >= 0.75 && hierarchyWeight <= 2) {
      return { level: 1, label: '直接适用', desc: '高度匹配的上位法，可直接引用' };
    }
    // 高情形相似 + 低层级 = 二级优先（候选，需检查上位法）
    if (situationScore >= SIMILARITY_THRESHOLD) {
      if (hierarchyWeight <= 2) {
        return { level: 2, label: '优先适用', desc: '高度匹配，但需确认与上位法不冲突' };
      }
      return { level: 3, label: '候选适用', desc: '情形高度相关，需反向对照上位法' };
    }
    // 中等相似度
    if (situationScore >= 0.4) {
      return { level: 4, label: '参考适用', desc: '部分相关，作为补充参考' };
    }
    // 低相似度
    return { level: 5, label: '背景参考', desc: '情形关联度低，仅作背景知识' };
  },

  /**
   * 反向检查上位法
   * 检查高相似的下位法规是否与上位法存在冲突
   */
  async checkUpperLaws(targetReg, allRegulations, query) {
    const upperHierarchies = UPPER_LEVELS[targetReg.hierarchy] || [];
    if (upperHierarchies.length === 0) {
      return { has_upper: false, conflicts: [], suggestion: '无上位法要求，直接适用' };
    }

    const upperRegs = allRegulations.filter(r => 
      upperHierarchies.includes(r.hierarchy) || upperHierarchies.includes(HIERARCHY_CN_EN[r.hierarchy])
    );

    if (upperRegs.length === 0) {
      return { has_upper: true, upper_count: 0, conflicts: [], suggestion: '有上位法但库中未收录，建议补充' };
    }

    // 检查与每条上位法的冲突
    const conflicts = [];
    for (const upperReg of upperRegs) {
      // 简单关键词冲突检测
      const conflict = await this.checkTwoRegulationsConflict(targetReg, upperReg, query);
      if (conflict.has_conflict) {
        conflicts.push({
          upper_reg: { id: upperReg.id, title: upperReg.title, hierarchy: upperReg.hierarchy },
          conflict_type: conflict.type,
          clause_a: conflict.clause_a,
          clause_b: conflict.clause_b,
          suggestion: conflict.suggestion
        });
      }
    }

    if (conflicts.length > 0) {
      return {
        has_upper: true,
        upper_count: upperRegs.length,
        conflicts,
        suggestion: `存在${conflicts.length}处与上位法冲突，需人工判断`,
        status: 'conflict'
      };
    }

    return {
      has_upper: true,
      upper_count: upperRegs.length,
      conflicts: [],
      suggestion: '与上位法无冲突，可作为优先适用',
      status: 'clear'
    };
  },

  /**
   * 检测两条法规是否冲突（针对特定情形）
   */
  async checkTwoRegulationsConflict(regA, regB, userQuery) {
    const { ragService } = await import('./ragService.js');

    // 提取关键差异点
    const keyPointsA = this.extractKeyDiscrepancies(regA.content, userQuery);
    const keyPointsB = this.extractKeyDiscrepancies(regB.content, userQuery);

    // 如果关键点没有差异，认为不冲突
    if (keyPointsA.length === 0 && keyPointsB.length === 0) {
      return { has_conflict: false };
    }

    // 用LLM判断是否有实质性冲突
    const prompt = `你是一个政府采购法规专家。请分析以下两条法规对用户情形的规定是否存在冲突。

【用户情形】：${userQuery}

【法规A（${regA.hierarchy}）】：《${regA.title}》
关键规定：${keyPointsA.join('；') || '无针对用户情形的具体规定'}

【法规B（${regB.hierarchy}）】：《${regB.title}》
关键规定：${keyPointsB.join('；') || '无针对用户情形的具体规定'}

判断标准：
1. 如果两条法规对同一情形（如金额标准、时间要求、资格条件）有不同规定，且下位法的规定比上位法更宽松或更严格，则可能构成冲突
2. 如果下位法的规定是上位法的具体化（更详细但不矛盾），则不构成冲突
3. 如果两条法规可以同时满足，则不构成冲突

输出JSON：
{
  "has_conflict": true/false,
  "conflict_type": "金额冲突/时间冲突/资格冲突/无实质冲突",
  "conflict_clause_a": "法规A中冲突的条款（限50字）",
  "conflict_clause_b": "法规B中冲突的条款（限50字）",
  "suggestion": "解决建议",
  "reasoning": "判断理由（50字内）"
}`;

    try {
      const result = await ragService.callLLM(prompt);
      const text = typeof result === 'string' ? result : result.message;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (e) {
      console.error('LLM冲突检测失败:', e.message);
    }

    return { has_conflict: false };
  },

  /**
   * 提取法规中对用户情形的关键差异点
   */
  extractKeyDiscrepancies(content, query) {
    if (!content) return [];
    const paragraphs = content.split(/[\n\r]+/);
    const keywords = this.extractKeywords(query);
    const results = [];

    for (const para of paragraphs) {
      const paraKeywords = this.extractKeywords(para);
      const overlap = keywords.filter(k => paraKeywords.includes(k));
      if (overlap.length >= 2) {
        // 提取数字和关键规定
        const numbers = para.match(/\d+/g);
        const ruleMatch = para.match(/不得|必须|应当|不超过|不低于|以上|以下|以内|以外/g);
        if (numbers || ruleMatch) {
          results.push(para.substring(0, 100));
        }
      }
    }

    return results.slice(0, 3); // 最多取3个关键点
  },

  /**
   * 为链路生成构建优化后的优先级Prompt上下文
   * 加入情形相似度排序结果
   */
  async buildEnhancedPriorityContext(query, procurementType, priceRange) {
    const pool = await getPool();
    
    // 获取相关法规
    let sql = `SELECT r.*, ph.level_value as hierarchy_rank
               FROM regulations r
               LEFT JOIN priority_hierarchy ph ON r.hierarchy COLLATE utf8mb4_unicode_ci = ph.level_name
               WHERE r.status = 'active'`;
    const params = [];

    if (procurementType && procurementType !== 'general') {
      sql += ` AND (r.tags LIKE ? OR r.category = ?)`;
      params.push(`%${procurementType}%`, procurementType);
    }

    const [regs] = await pool.execute(sql, params);

    // 计算优先级
    const priorityList = await this.computeRegulationPriority(query, regs);

    // 分层展示
    const tier1 = priorityList.filter(r => r.priority_tier.level === 1);
    const tier2 = priorityList.filter(r => r.priority_tier.level === 2);
    const tier3 = priorityList.filter(r => r.priority_tier.level === 3);
    const tier4 = priorityList.filter(r => r.priority_tier.level === 4);

    let context = `【智能优先级体系】（综合情形相似度 + 层级权重）

## 情形匹配分析
用户情形：${query}
采购类型：${procurementType}
金额区间：${priceRange}

## 优先级分层

### 🔴 一级优先（直接适用）
情形高度匹配的上位法，可直接引用：
${tier1.map(r => `  ✓ 《${r.title}》（${r.hierarchy}，情形匹配度:${Math.round(r.situation_score*100)}%）`).join('\n') || '  无'}

### 🟠 二级优先（优先适用）
情形高度匹配，但需确认与上位法不冲突：
${tier2.map(r => `  ✓ 《${r.title}》（${r.hierarchy}，情形匹配度:${Math.round(r.situation_score*100)}%）`).join('\n') || '  无'}

### 🟡 三级候选（候选适用）
情形高度相关，需反向对照上位法：
${tier3.map(r => `  ○ 《${r.title}》（${r.hierarchy}，情形匹配度:${Math.round(r.situation_score*100)}%）`).join('\n') || '  无'}
${tier3.length > 0 ? '\n  ⚠️ 需检查与上位法是否冲突后方可作为主要依据' : ''}

### 🟢 四级参考（参考适用）
部分相关，作为补充参考：
${tier4.slice(0, 5).map(r => `  - 《${r.title}》（${r.hierarchy}，情形匹配度:${Math.round(r.situation_score*100)}%）`).join('\n') || '  无'}
${tier4.length > 5 ? `  ... 还有${tier4.length - 5}条` : ''}

## 重要原则
1. **情形匹配 > 层级优先**：当下位法与用户情形更匹配时，可优先于一般上位法
2. **上位法检查**：候选法规需反向检查上位法，无冲突方可作为优先解答
3. **冲突处理**：如遇法规冲突，优先高匹配度法规，但需在链路中标注冲突点`;

    return {
      context,
      priority_list: priorityList.slice(0, 10),
      has_conflicts: tier3.some(r => r.upper_law_check?.status === 'conflict'),
      conflict_regulations: tier3.filter(r => r.upper_law_check?.status === 'conflict')
    };
  },

  /**
   * 生成冲突提示信息（供UI展示）
   */
  generateConflictAlert(conflictData) {
    const alerts = [];

    if (conflictData.conflicts?.length > 0) {
      alerts.push({
        type: 'conflict',
        level: 'warning',
        title: '⚠️ 发现法规冲突',
        message: `《${conflictData.title}》与上位法存在${conflictData.conflicts.length}处冲突`,
        details: conflictData.conflicts.map(c => ({
          upper_reg: c.upper_reg.title,
          upper_hierarchy: c.upper_reg.hierarchy,
          conflict_type: c.conflict_type,
          clause_a: c.clause_a,
          clause_b: c.clause_b,
          suggestion: c.suggestion
        })),
        action: {
          text: '建议咨询采购专业人员',
          hint: '此类冲突需结合单位实际情况和最新政策解读，建议联系单位采购部门或法务人员'
        }
      });
    }

    return alerts;
  }
};

export default situationScorer;
