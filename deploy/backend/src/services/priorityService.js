/**
 * 优先级服务 - 负责法规优先级计算、层级判断
 * 
 * 【重要更新 2026-03-20】
 * 旧版：纯层级权重（国家 > 地方 > 单位）
 * 新版：情形相似度 × 层级权重 + 上位法反向检查
 * 
 * 核心变化：
 * 1. 情形相似度占主导（60%权重）
 * 2. 层级权重辅助（40%权重）
 * 3. 高相似度法规需反向检查上位法，无冲突才可优先
 * 4. 链路生成时按综合得分排序，而非粗暴的层级排序
 */
import { getPool } from '../models/mysqlModel.js';
import { situationScorer } from './situationScorer.js';

// 层级权重映射（数字越小优先级越高）
const HIERARCHY_WEIGHT = {
  '国家法律': 1,
  '行政法规': 2,
  '部门规章': 3,
  '地方性法规': 4,
  '内部制度': 5,
  'national_law': 1,
  'admin_regulation': 2,
  'dept_rule': 3,
  'local_regulation': 4,
  'internal': 5
};

export const priorityService = {
  /**
   * 计算法规综合优先级分数（新版：情形相似度 + 层级权重）
   * 
   * @param {Object} regulation - 法规对象
   * @param {string} query - 用户情形描述（用于计算情形相似度）
   * @returns {Object} { score, situation_score, hierarchy_weight, composite_score, tier }
   */
  async computePriorityScore(regulation, query = '') {
    const hierarchyWeight = HIERARCHY_WEIGHT[regulation.hierarchy] || 5;
    const userPriority = regulation.priority_level || 5;

    // 如果有情形描述，进行智能评分
    if (query) {
      const scored = await situationScorer.computeRegulationPriority(
        query, 
        [{ ...regulation, situation_score: null, composite_score: null }],
        { skipBelowScore: 0 }
      );
      if (scored.length > 0) {
        const result = scored[0];
        return {
          score: hierarchyWeight * 10 + userPriority,
          situation_score: result.situation_score,
          situation_method: result.situation_method,
          hierarchy_weight: hierarchyWeight,
          composite_score: result.composite_score,
          tier: result.priority_tier
        };
      }
    }

    // 兜底：旧版权重计算
    return {
      score: hierarchyWeight * 10 + userPriority,
      situation_score: 0,
      hierarchy_weight: hierarchyWeight,
      composite_score: (1 / hierarchyWeight) * 0.4 + 0.2 * 0.6,
      tier: { level: 4, label: '层级优先', desc: '按层级权重排序' }
    };
  },

  /**
   * 判断两条法规谁优先（新版：考虑情形相似度）
   * @param {Object} a - 法规A
   * @param {Object} b - 法规B
   * @param {string} query - 用户情形描述
   * @returns { 'a','b','equal' } a代表A优先，B代表B优先
   */
  compareTwo(a, b, query = '') {
    // 如果有情形描述，用新版综合评分
    if (query) {
      const scoreA = this._getCompositeScore(a, query);
      const scoreB = this._getCompositeScore(b, query);
      if (scoreA > scoreB) return 'a';
      if (scoreA < scoreB) return 'b';
      return 'equal';
    }
    // 兜底：旧版层级比较
    const scoreA = HIERARCHY_WEIGHT[a.hierarchy] * 10 + (a.priority_level || 5);
    const scoreB = HIERARCHY_WEIGHT[b.hierarchy] * 10 + (b.priority_level || 5);
    if (scoreA < scoreB) return 'a';
    if (scoreA > scoreB) return 'b';
    return 'equal';
  },

  /**
   * 计算综合得分（内部用）
   */
  _getCompositeScore(regulation, query) {
    const hierarchyWeight = HIERARCHY_WEIGHT[regulation.hierarchy] || 5;
    // 同步计算（用关键词快速相似度）
    const keywordScore = situationScorer.keywordSimilarity(query, regulation);
    // 综合得分：情形相似度60% + 层级权重40%
    return keywordScore * 0.6 + (1 / hierarchyWeight) * 0.4;
  },

  /**
   * 获取法规适用的优先规则说明
   */
  getPriorityRuleText(reg) {
    const winner = HIERARCHY_WEIGHT[reg.hierarchy] || 5;
    const rules = [];
    if (reg.hierarchy === '国家法律') rules.push('宪法和法律具有最高效力');
    else if (reg.hierarchy === '行政法规') rules.push('行政法规效力高于部门规章和地方性法规');
    else if (reg.hierarchy === '部门规章') rules.push('部门规章与地方性法规冲突时，报国务院裁决');
    else if (reg.hierarchy === '内部制度') rules.push('内部制度不得与上位法冲突，冲突则无效');
    if (reg.priority_level <= 2) rules.push(`优先级等级：${reg.priority_level}（高优先）`);
    return rules.join('；');
  },

  /**
   * 获取所有有效法规，按优先级排序
   */
  async getAllRegulationsByPriority(category = null) {
    const pool = await getPool();
    let sql = `SELECT r.*, ph.level_value as hierarchy_rank
               FROM regulations r
               LEFT JOIN priority_hierarchy ph ON r.hierarchy COLLATE utf8mb4_unicode_ci = ph.level_name
               WHERE r.status = 'active'`;
    const params = [];
    
    if (category) {
      sql += ` AND r.category = ?`;
      params.push(category);
    }
    
    sql += ` ORDER BY ph.level_value ASC, r.priority_level ASC, r.effective_date DESC`;
    
    const [rows] = await pool.execute(sql, params);
    return rows;
  },

  /**
   * 批量更新法规优先级
   */
  async batchUpdatePriority(updates) {
    const pool = await getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const u of updates) {
        await conn.execute(
          `UPDATE regulations SET priority_level = ?, hierarchy = ?, updated_at = NOW() WHERE id = ?`,
          [u.priority_level, u.hierarchy, u.id]
        );
      }
      await conn.commit();
      return { success: true, count: updates.length };
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  /**
   * 获取优先级层级列表（供前端下拉）
   */
  async getHierarchyLevels() {
    const pool = await getPool();
    const [rows] = await pool.execute(
      `SELECT level_name, level_value, display_order, description FROM priority_hierarchy ORDER BY display_order`
    );
    return rows;
  },

  /**
   * 构建链路生成Prompt时用的优先级上下文（新版智能优先级）
   * 格式化为 LLM 可理解的文本
   * 
   * @param {string} query - 用户情形描述（用于情形相似度排序）
   * @param {string} procurementType - 采购类型
   * @param {string} priceRange - 金额区间
   */
  async buildPriorityContext(query = '', procurementType = '', priceRange = '') {
    // 如果有情形描述，使用智能优先级排序
    if (query) {
      const enhanced = await situationScorer.buildEnhancedPriorityContext(
        query, procurementType, priceRange
      );
      return enhanced;
    }

    // 兜底：无情形描述时用旧版权层排序
    const regs = await this.getAllRegulationsByPriority();
    const lines = regs.map(r => {
      const rank = HIERARCHY_WEIGHT[r.hierarchy] || 5;
      return `[优先级${rank}] ${r.hierarchy}《${r.title}》(ID:${r.id}) - 条款数:${this.countClauses(r.content)}`;
    });
    return {
      context: `【法规优先级体系】（数字越小优先级越高）\n${lines.join('\n')}\n\n【优先级规则】\n1. 国家法律 > 行政法规 > 部门规章 > 地方性法规 > 内部制度\n2. 同层级时 priority_level 小的优先\n3. 内部制度不得与上位法冲突\n4. 生成链路时请优先引用高优先级法规的条款`,
      priority_list: regs.slice(0, 10),
      has_conflicts: false
    };
  },


  countClauses(content) {
    if (!content) return 0;
    // 简单计数：统计"第X条"出现的次数
    const matches = content.match(/第[一二三四五六七八九十百零\d]+条/g);
    return matches ? matches.length : 0;
  }
};

export default priorityService;
