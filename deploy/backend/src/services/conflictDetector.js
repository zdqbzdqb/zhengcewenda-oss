/**
 * 冲突检测服务 - 检测法规间冲突，支持人工审查
 */
import { getPool } from '../models/mysqlModel.js';
import { v4 as uuidv4 } from 'uuid';
import { priorityService } from './priorityService.js';

/**
 * 冲突检测策略：
 * 1. 提取两条法规中关于同一事项（如：金额门槛、时间要求、主体资格、审批权限）的规定
 * 2. 使用 LLM 判断是否存在矛盾
 * 3. 写入冲突表，等待人工确认
 */

export const conflictDetector = {
  /**
   * 检测单条新法规与知识库中已有法规的冲突
   * @param {Object} newReg - 新上传的法规 { id, title, content, hierarchy, priority_level }
   * @returns {Object} { conflicts: [], stats: {} }
   */
  async detectConflictsForNewRegulation(newReg) {
    const pool = await getPool();
    
    // 获取所有已有法规
    const [existing] = await pool.execute(
      `SELECT r.*, ph.level_value as hierarchy_rank
       FROM regulations r
       LEFT JOIN priority_hierarchy ph ON r.hierarchy COLLATE utf8mb4_unicode_ci = ph.level_name
       WHERE r.status = 'active' AND r.id != ?`,
      [newReg.id]
    );

    const conflicts = [];
    
    for (const existingReg of existing) {
      // 跳过完全相同层级的非关键法规
      if (existingReg.hierarchy === newReg.hierarchy && existingReg.priority_level === newReg.priority_level) {
        continue;
      }

      // 用关键词快速筛选可能冲突的法规
      const conflictType = this.findPotentialConflictType(newReg, existingReg);
      if (!conflictType) continue;

      // 提取冲突条款
      const clauses = this.extractRelevantClauses(newReg, existingReg, conflictType);
      
      if (clauses.conflict_clause_a && clauses.conflict_clause_b) {
        conflicts.push({
          id: uuidv4(),
          regulation_a_id: newReg.id,
          regulation_b_id: existingReg.id,
          conflict_type: conflictType,
          conflict_description: `【${conflictType}】新法规《${newReg.title}》与已有法规《${existingReg.title}》在"${clauses.topic}"上存在差异`,
          conflict_clause_a: clauses.conflict_clause_a,
          conflict_clause_b: clauses.conflict_clause_b,
          resolution_status: 'pending',
          created_at: new Date()
        });
      }
    }

    return { conflicts, count: conflicts.length };
  },

  /**
   * 快速判断两条法规是否可能有冲突（基于关键词匹配）
   */
  findPotentialConflictType(regA, regB) {
    // 定义冲突检测关键词映射
    const conflictKeywords = {
      '金额门槛': ['金额', '限额', '标准', '超过', '以下', '起点', '最高', '最低'],
      '时间要求': ['天数', '工作日', '日历日', '期限', '超时', '提前', '延后'],
      '主体资格': ['资质', '资格', '门槛', '条件', '必须具备', '应当具备', '不得'],
      '审批权限': ['审批', '审核', '批准', '决定', '授权', '负责', '主管'],
      '公示要求': ['公示', '公告', '公告期', '公示期', '发布', '公开']
    };

    // 检测内容相似度（简单词重叠）
    const getKeywords = (text) => {
      const words = (text || '').match(/[\u4e00-\u9fa5]{2,}/g) || [];
      return [...new Set(words)];
    };

    const keywordsA = getKeywords(regA.title + ' ' + regA.content);
    const keywordsB = getKeywords(regB.title + ' ' + regB.content);
    
    const intersection = keywordsA.filter(w => keywordsB.includes(w));
    
    if (intersection.length < 3) return null; // 相似度太低，不检测

    // 判断冲突类型
    for (const [type, typeKeywords] of Object.entries(conflictKeywords)) {
      const found = typeKeywords.filter(kw => intersection.includes(kw));
      if (found.length >= 2) return type;
    }

    return '条款冲突'; // 默认类型
  },

  /**
   * 提取相关条款（简化版：找包含关键词的段落）
   */
  extractRelevantClauses(regA, regB, conflictType) {
    const getRelevantParagraph = (content, keywords) => {
      if (!content) return '';
      const paragraphs = content.split(/[\n\r]+/);
      for (const para of paragraphs) {
        for (const kw of keywords) {
          if (para.includes(kw)) return para.trim().substring(0, 300);
        }
      }
      return paragraphs[0]?.substring(0, 300) || '';
    };

    const typeKeywords = {
      '金额门槛': ['金额', '限额', '标准', '超过', '以下', '起点', '最高', '最低'],
      '时间要求': ['天数', '工作日', '日历日', '期限', '超时', '提前', '延后'],
      '主体资格': ['资质', '资格', '门槛', '条件', '必须具备', '应当具备', '不得'],
      '审批权限': ['审批', '审核', '批准', '决定', '授权', '负责', '主管'],
      '公示要求': ['公示', '公告', '公告期', '公示期', '发布', '公开']
    };

    const keywords = typeKeywords[conflictType] || ['金额', '时间', '条件'];
    
    return {
      topic: conflictType,
      conflict_clause_a: getRelevantParagraph(regA.content, keywords),
      conflict_clause_b: getRelevantParagraph(regB.content, keywords)
    };
  },

  /**
   * 用 LLM 进行深度冲突检测（离线 Ollama）
   */
  async detectConflictsWithLLM(regA, regB) {
    const { ragService } = await import('./ragService.js');
    
    const prompt = `你是一个政府采购法规专家。请判断以下两条法规是否存在实质性冲突。

法规A：《${regA.title}》
${regA.content.substring(0, 1000)}

法规B：《${regB.title}》
${regB.content.substring(0, 1000)}

判断标准：
1. 如果两条法规对同一事项（如：金额标准、时间要求、资格条件、审批权限）有不同规定，且这些规定不能同时满足，则构成冲突
2. 如果两条法规可以同时适用（如：一个是总则，一个是实施细则），则不构成冲突
3. 如果两条法规只是表述不同但实质一致，则不构成冲突

请以JSON格式输出分析结果：
{
  "has_conflict": true/false,
  "conflict_type": "金额门槛/时间要求/主体资格/审批权限/公示要求/其他",
  "conflict_description": "简要说明冲突内容",
  "clause_a": "法规A中冲突条款原文（限100字）",
  "clause_b": "法规B中冲突条款原文（限100字）",
  "resolution_suggestion": "解决建议"
}`;

    try {
      const result = await ragService.callLLM(prompt);
      const text = typeof result === 'string' ? result : result.message;
      
      // 尝试解析 JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      return { has_conflict: false, raw_response: text };
    } catch (e) {
      console.error('LLM冲突检测失败:', e.message);
      return { has_conflict: false, error: e.message };
    }
  },

  /**
   * 保存冲突到数据库
   */
  async saveConflicts(conflicts) {
    if (!conflicts.length) return { saved: 0 };
    
    const pool = await getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const c of conflicts) {
        await conn.execute(
          `INSERT INTO regulation_conflicts 
           (id, regulation_a_id, regulation_b_id, conflict_type, conflict_description, 
            conflict_clause_a, conflict_clause_b, resolution_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NOW())`,
          [c.id, c.regulation_a_id, c.regulation_b_id, c.conflict_type,
           c.conflict_description, c.conflict_clause_a, c.conflict_clause_b]
        );
      }
      await conn.commit();
      return { saved: conflicts.length };
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  /**
   * 获取待处理的冲突列表
   */
  async getPendingConflicts() {
    const pool = await getPool();
    const [rows] = await pool.execute(
      `SELECT c.*, 
              ra.title as regulation_a_title, ra.hierarchy as hierarchy_a,
              rb.title as regulation_b_title, rb.hierarchy as hierarchy_b
       FROM regulation_conflicts c
       LEFT JOIN regulations ra ON c.regulation_a_id = ra.id
       LEFT JOIN regulations rb ON c.regulation_b_id = rb.id
       WHERE c.resolution_status = 'pending'
       ORDER BY c.created_at DESC`
    );
    return rows;
  },

  /**
   * 人工确认冲突解决方案
   */
  async resolveConflict(conflictId, resolution, resolvedBy) {
    const pool = await getPool();
    await pool.execute(
      `UPDATE regulation_conflicts 
       SET resolution_status = 'resolved', 
           resolution_note = ?, 
           resolved_by = ?,
           resolved_at = NOW()
       WHERE id = ?`,
      [resolution.note, resolvedBy, conflictId]
    );
    return { success: true };
  },

  /**
   * 根据优先级判断冲突中哪方应该"胜出"
   * 返回更优先的法规信息
   */
  async getWinnerSuggestion(conflictId) {
    const pool = await getPool();
    const [rows] = await pool.execute(
      `SELECT c.*, ra.hierarchy as hierarchy_a, ra.priority_level as priority_a,
              rb.hierarchy as hierarchy_b, rb.priority_level as priority_b
       FROM regulation_conflicts c
       LEFT JOIN regulations ra ON c.regulation_a_id = ra.id
       LEFT JOIN regulations rb ON c.regulation_b_id = rb.id
       WHERE c.id = ?`,
      [conflictId]
    );

    if (!rows.length) return null;
    const c = rows[0];

    const winner = priorityService.compareTwo(
      { hierarchy: c.hierarchy_a, priority_level: c.priority_a },
      { hierarchy: c.hierarchy_b, priority_level: c.priority_b }
    );

    const winnerReg = winner === 'a' 
      ? { id: c.regulation_a_id, title: c.regulation_a_title, hierarchy: c.hierarchy_a }
      : { id: c.regulation_b_id, title: c.regulation_b_title, hierarchy: c.hierarchy_b };

    return {
      suggestion: `建议优先适用《${winnerReg.title}》（${winnerReg.hierarchy}）`,
      winner_id: winnerReg.id,
      winner_title: winnerReg.title,
      conflict_id: conflictId
    };
  }
};

export default conflictDetector;
