/**
 * 优先级 + 冲突检测 API 路由
 * 
 * 【更新 2026-03-20】
 * - 新增情形相似度查询：POST /api/priority/score
 * - 集成 situationScorer 智能评分
 */
import { Router } from 'express';
import { priorityService } from '../services/priorityService.js';
import { conflictDetector } from '../services/conflictDetector.js';
import { flowGenerator } from '../services/flowGenerator.js';
import { situationScorer } from '../services/situationScorer.js';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import { getPool, regulationRepository } from '../models/mysqlModel.js';

const router = Router();

// ========== 优先级管理 ==========

// 获取层级列表
router.get('/hierarchy', async (req, res) => {
  try {
    const levels = await priorityService.getHierarchyLevels();
    res.json({ success: true, data: levels });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 获取所有法规（按优先级排序）
router.get('/regulations', async (req, res) => {
  try {
    const { category } = req.query;
    const regs = await priorityService.getAllRegulationsByPriority(category);
    res.json({ success: true, data: regs });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 批量更新法规优先级
router.put('/regulations/priority', async (req, res) => {
  try {
    const { updates } = req.body;
    if (!Array.isArray(updates)) {
      return res.status(400).json({ success: false, error: 'updates必须是数组' });
    }
    const result = await priorityService.batchUpdatePriority(updates);
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ========== 情形相似度查询（新版优先级核心接口）==========
// 师傅说：不能粗暴地用层级决定优先级，要结合情形相似度判断

/**
 * POST /api/priority/score
 * 用户输入一个情形描述，返回按智能优先级排序的法规列表
 * 
 * Body: {
 *   query: string,           // 用户情形描述，如"采购一批办公电脑，预算50万"
 *   procurement_type?: string,  // 采购类型：goods/service/engineering/it
 *   price_range?: string,       // 金额区间
 *   category?: string          // 可选：筛选特定类别法规
 * }
 * 
 * Response: {
 *   success: true,
 *   data: {
 *     query,                  // 原查询
 *     regulations: [          // 排序后的法规列表
 *       {
 *         id, title, hierarchy, priority_tier, situation_score,
 *         composite_score, upper_law_check: { status, conflicts, suggestion }
 *       }
 *     ],
 *     has_conflicts: boolean,  // 是否有冲突需要关注
 *     conflict_alerts: []     // 冲突提示信息
 *   }
 * }
 */
router.post('/score', async (req, res) => {
  try {
    const { query, procurement_type, price_range, category } = req.body;

    if (!query || query.trim().length < 5) {
      return res.status(400).json({ 
        success: false, 
        error: 'query必须至少5个字，用于计算情形相似度' 
      });
    }

    const pool = await getPool();
    
    // 获取相关法规
    let sql = `SELECT r.*, ph.level_value as hierarchy_rank
               FROM regulations r
               LEFT JOIN priority_hierarchy ph ON r.hierarchy COLLATE utf8mb4_unicode_ci = ph.level_name
               WHERE r.status = 'active'`;
    const params = [];

    if (category) {
      sql += ` AND r.category = ?`;
      params.push(category);
    }

    const [regs] = await pool.execute(sql, params);

    // 计算智能优先级
    const ranked = await situationScorer.computeRegulationPriority(query, regs, {
      skipBelowScore: 0.2,
      includeUpperLawCheck: true
    });

    // 提取冲突警告
    const conflictAlerts = [];
    const hasConflicts = ranked.some(r => r.upper_law_check?.status === 'conflict');

    if (hasConflicts) {
      const conflictRegs = ranked.filter(r => r.upper_law_check?.status === 'conflict');
      for (const reg of conflictRegs) {
        conflictAlerts.push(...situationScorer.generateConflictAlert(reg));
      }
    }

    res.json({
      success: true,
      data: {
        query,
        procurement_type,
        price_range,
        total_count: ranked.length,
        regulations: ranked.map(r => ({
          id: r.id,
          title: r.title,
          hierarchy: r.hierarchy,
          category: r.category,
          priority_tier: r.priority_tier,
          situation_score: r.situation_score,
          situation_method: r.situation_method,
          hierarchy_weight: r.hierarchy_weight,
          composite_score: r.composite_score,
          upper_law_check: r.upper_law_check || null,
          tags: r.tags
        })),
        has_conflicts: hasConflicts,
        conflict_alerts: conflictAlerts,
        summary: {
          tier1_count: ranked.filter(r => r.priority_tier.level === 1).length,
          tier2_count: ranked.filter(r => r.priority_tier.level === 2).length,
          tier3_count: ranked.filter(r => r.priority_tier.level === 3).length,
          tier4_count: ranked.filter(r => r.priority_tier.level === 4).length
        }
      }
    });
  } catch (e) {
    console.error('情形相似度计算失败:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * GET /api/priority/similarity/:id
 * 计算单条法规与当前情形的相似度
 */
router.get('/similarity/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { query } = req.query;

    if (!query) {
      return res.status(400).json({ success: false, error: 'query参数必填' });
    }

    const pool = await getPool();
    const [rows] = await pool.execute(
      `SELECT r.*, ph.level_value as hierarchy_rank
       FROM regulations r
       LEFT JOIN priority_hierarchy ph ON r.hierarchy COLLATE utf8mb4_unicode_ci = ph.level_name
       WHERE r.id = ? AND r.status = 'active'`,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ success: false, error: '法规不存在' });
    }

    const reg = rows[0];
    const scored = await situationScorer.computeRegulationPriority(query, [reg]);
    const result = scored[0];

    res.json({
      success: true,
      data: {
        id: reg.id,
        title: reg.title,
        hierarchy: reg.hierarchy,
        priority_tier: result.priority_tier,
        situation_score: result.situation_score,
        situation_method: result.situation_method,
        composite_score: result.composite_score,
        upper_law_check: result.upper_law_check
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * GET /api/priority/tiers
 * 获取优先级层级说明（供前端展示）
 */
router.get('/tiers', async (req, res) => {
  res.json({
    success: true,
    data: [
      { level: 1, label: '一级优先（直接适用）', color: '#f56c6c', icon: '🔴', desc: '高度匹配的上位法，可直接引用，无需额外检查' },
      { level: 2, label: '二级优先（优先适用）', color: '#e6a23c', icon: '🟠', desc: '高度匹配，但需确认与上位法不冲突' },
      { level: 3, label: '三级候选（候选适用）', color: '#909399', icon: '🟡', desc: '情形高度相关，需反向对照上位法，无冲突才可作为主要依据' },
      { level: 4, label: '四级参考（参考适用）', color: '#67c23a', icon: '🟢', desc: '部分相关，作为补充参考' },
      { level: 5, label: '五级背景（背景参考）', color: '#909399', icon: '⚪', desc: '情形关联度低，仅作背景知识' }
    ]
  });
});

// ========== 冲突检测 ==========

// 获取待处理冲突列表
router.get('/conflicts', async (req, res) => {
  try {
    const conflicts = await conflictDetector.getPendingConflicts();
    res.json({ success: true, data: conflicts });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 人工确认冲突解决方案
router.post('/conflicts/:id/resolve', async (req, res) => {
  try {
    const { resolution, resolved_by } = req.body;
    const result = await conflictDetector.resolveConflict(req.params.id, resolution, resolved_by);
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 获取冲突解决建议
router.get('/conflicts/:id/suggestion', async (req, res) => {
  try {
    const suggestion = await conflictDetector.getWinnerSuggestion(req.params.id);
    res.json({ success: true, data: suggestion });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ========== 文档上传（增强版：支持优先级指定 + 自动冲突检测）==========

// 增强版上传 - 上传时指定优先级
router.post('/documents/upload-with-priority', async (req, res) => {
  const pool = await getPool();
  
  try {
    const { title, content, category, hierarchy, priority_level, tags } = req.body;

    if (!content || !title) {
      return res.status(400).json({ success: false, error: 'title和content必填' });
    }

    // 1. 保存法规
    const [result] = await pool.execute(
      `INSERT INTO regulations (id, title, content, category, hierarchy, priority_level, tags, status, effective_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', NOW())`,
      [uuidv4(), title, content, category || '内部制度', hierarchy || '内部制度', priority_level || 5, JSON.stringify(tags || [])]
    );
    
    const [rows] = await pool.execute('SELECT LAST_INSERT_ID() as id');
    const regId = rows[0].id;
    const newReg = { id: regId, title, content, category, hierarchy, priority_level, tags };

    // 2. 自动检测冲突
    const { conflicts, count } = await conflictDetector.detectConflictsForNewRegulation(newReg);
    
    if (conflicts.length > 0) {
      await conflictDetector.saveConflicts(conflicts);
    }

    res.json({
      success: true,
      data: {
        id: regId,
        title,
        conflict_count: count,
        conflicts: conflicts.map(c => ({
          id: c.id,
          type: c.conflict_type,
          description: c.conflict_description,
          with_regulation: c.regulation_b_id,
          status: 'pending'
        }))
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ========== 链路生成 ==========

// 触发智能生成链路
router.post('/flow/generate', async (req, res) => {
  try {
    const { procurement_type, price_range, focus_regulations, existing_flow_id, existing_flow } = req.body;
    
    const result = await flowGenerator.generateFlow({
      procurementType: procurement_type || 'general',
      priceRange: price_range || '',
      focusRegulations: focus_regulations || [],
      existingFlowId: existing_flow_id || null,
      existingFlowJson: existing_flow || null
    });
    
    res.json({ success: true, data: result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 获取生成历史
router.get('/flow/tasks', async (req, res) => {
  try {
    const { status } = req.query;
    const tasks = await flowGenerator.getGenerationTasks(status);
    res.json({ success: true, data: tasks });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 确认并应用生成结果
router.post('/flow/tasks/:id/apply', async (req, res) => {
  try {
    const { reviewed_by, review_note } = req.body;
    const result = await flowGenerator.applyGeneratedFlow(req.params.id, reviewed_by || 'system');
    
    // 更新任务备注
    if (review_note) {
      const pool = await getPool();
      await pool.execute(
        `UPDATE flow_generation_tasks SET review_note = ?, updated_at = NOW() WHERE id = ?`,
        [review_note, req.params.id]
      );
    }
    
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 否定生成结果
router.post('/flow/tasks/:id/reject', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.execute(
      `UPDATE flow_generation_tasks SET task_status = 'rejected', updated_at = NOW() WHERE id = ?`,
      [req.params.id]
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

export default router;
