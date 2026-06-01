/**
 * 链路生成服务 - 根据法规库智能生成/更新采购流程链路
 */
import { v4 as uuidv4 } from 'uuid';
import { getPool } from '../models/mysqlModel.js';
import { ragService } from './ragService.js';
import { priorityService } from './priorityService.js';

const TYPE_MAP = {
  goods: '货物采购',
  service: '服务采购',
  engineering: '工程采购',
  it: '信息化采购',
  general: '通用采购'
};

const PRICE_RANGE_MAP = {
  'goods_open_tender': { label: '货物公开招标（≥200万）', amount: '≥200万元', threshold: '200万', method: '公开招标' },
  'goods_competitive': { label: '货物竞争性谈判（100-200万）', amount: '100-200万元', threshold: '100-200万', method: '竞争性谈判' },
  'goods_inquiry': { label: '货物询价采购（≤100万）', amount: '≤100万元', threshold: '100万', method: '询价采购' },
  'goods_single': { label: '货物单一来源采购', amount: '不限', threshold: '不限', method: '单一来源采购' },
  'service_open_tender': { label: '服务公开招标（≥100万）', amount: '≥100万元', threshold: '100万', method: '公开招标' },
  'service_competitive': { label: '服务竞争性谈判（≤100万）', amount: '≤100万元', threshold: '100万', method: '竞争性谈判' },
  'engineering_open_tender': { label: '工程公开招标（≥400万）', amount: '≥400万元', threshold: '400万', method: '公开招标' },
  'engineering_competitive': { label: '工程竞争性谈判（≤400万）', amount: '≤400万元', threshold: '400万', method: '竞争性谈判' },
  'it_open_tender': { label: '信息化公开招标（≥200万）', amount: '≥200万元', threshold: '200万', method: '公开招标' },
  'it_competitive': { label: '信息化竞争性谈判/询价（≤200万）', amount: '≤200万元', threshold: '200万', method: '竞争性谈判或询价' },
  'goods_all': { label: '货物采购全区间', amount: '不限', threshold: '不限', method: '根据金额确定' },
  'service_all': { label: '服务采购全区间', amount: '不限', threshold: '不限', method: '根据金额确定' },
  'engineering_all': { label: '工程采购全区间', amount: '不限', threshold: '不限', method: '根据金额确定' },
  'it_all': { label: '信息化采购全区间', amount: '不限', threshold: '不限', method: '根据金额确定' },
};

// 中文数字转阿拉伯数字
const CN_MAP = { '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10, '百': 100 };
function cnToNum(cn) {
  if (/^\d+$/.test(cn)) return parseInt(cn);
  let result = 0, temp = 0;
  for (const c of cn) {
    if (CN_MAP[c] !== undefined) {
      if (c === '十') { temp = temp === 0 ? 1 : temp; result += temp * 10; temp = 0; }
      else if (c === '百') { temp = temp === 0 ? 1 : temp; result += temp * 100; temp = 0; }
      else { temp += CN_MAP[c]; }
    }
  }
  return result + temp;
}

export const flowGenerator = {
  async generateFlow(options = {}) {
    const {
      procurementType = 'general',
      priceRange = '',
      focusRegulations = [],
      existingFlowId = null,
      existingFlowJson = null
    } = options;

    const regs = await priorityService.getAllRegulationsByPriority();
    // 新版：基于用户情形构建智能优先级上下文
    const priorityResult = await priorityService.buildPriorityContext(
      `${typeName} ${priceInfo.label} ${priceInfo.threshold}`,
      procurementType,
      priceRange
    );
    const regDetails = await this.getRegulationDetails(focusRegulations.length ? focusRegulations : regs.map(r => r.id));

    const typeName = TYPE_MAP[procurementType] || '通用采购';
    const priceInfo = PRICE_RANGE_MAP[priceRange] || { label: '通用', amount: '不限', threshold: '不限', method: '根据具体情况确定' };

    // 构建法规ID映射，供Prompt使用
    // 使用智能优先级排序后的列表
    const sortedRegs = priorityResult.priority_list?.length > 0 
      ? priorityResult.priority_list 
      : regs;
    
    const regText = sortedRegs.map(r =>
      `[ID=${r.id}] ${r.hierarchy}《${r.title}》(${r.priority_tier?.label || `层级${r.hierarchy_weight || r.hierarchy}`}, 情形匹配:${Math.round((r.situation_score || 0.5)*100)}%)\n${(r.content || '').substring(0, 600)}`
    ).join('\n\n---\n');

    // 生成法规ID引用示例（直接用真实ID）
    const exampleRegIds = sortedRegs.slice(0, 5).map(r => `"${r.id}"`).join(', ');

    // 冲突提示（如果有）
    let conflictAlert = '';
    if (priorityResult.has_conflicts) {
      conflictAlert = `\n【⚠️ 法规冲突警告】\n检测到以下法规存在冲突，请在链路中标注并给出说明：\n`;
      conflictAlert += priorityResult.conflict_regulations.map(r => 
        `  - 《${r.title}》与上位法存在冲突（${r.upper_law_check?.conflicts?.length}处）`
      ).join('\n');
      conflictAlert += `\n建议在链路中标注冲突节点，提示用户咨询专业人员`;
    }
    const prompt = `你是一个政府采购流程专家。请根据以下法规库，为【${typeName}】（${priceInfo.label}）生成一条精确的采购流程链路。

${priceInfo.method}的金额条件：${priceInfo.threshold}。
${conflictAlert}

${priceInfo.method}对应的法律依据如下（请优先引用高优先级法规）：
${regText}

【重要】JSON中 regulations 字段必须填写真实数据库ID（格式：数字字符串，如 ${exampleRegIds || '"1","2"' }），不要用"第X条"或法规名称文字！

【优先级说明】
- 一级优先（直接适用）：高度匹配的上位法，可直接引用
- 二级优先（优先适用）：高度匹配但需确认与上位法不冲突
- 三级候选（候选适用）：需反向对照上位法，无冲突才可优先

请以严格的JSON格式输出：
{
  "flow_name": "流程名称",
  "procurement_type": "${typeName}",
  "price_range": "${priceInfo.label}",
  "summary": "流程概述（50字内）",
  "applicable_regulations": [${exampleRegIds || '""'}],
  "nodes": [
    {
      "id": "node-001",
      "name": "节点名称",
      "type": "start/step/decision/end",
      "description": "节点描述（30字内）",
      "detail": "详细说明",
      "owner_dept": "负责部门",
      "duration_days": 3,
      "required_docs": ["文件1"],
      "regulations": ["${regs[0]?.id || '1'}", "${regs[1]?.id || '2'}"],
      "sort_order": 1,
      "next_nodes": ["node-002"]
    }
  ],
  "edge_relations": [
    {"from": "node-001", "to": "node-002", "condition": "审批通过后", "type": "NEXT"}
  ]
}

【注意事项】：
1. 节点数6-12个，根据采购方式和金额区间精准定制
2. regulations 字段必须填写真实数据库ID，不能写"第X条"或法规名称
3. 金额条件（200万/100万/400万）必须关联对应法规
4. JSON必须可直接解析`;

    const llmOutput = await ragService.callLLM(prompt);
    const outputText = typeof llmOutput === 'string' ? llmOutput : llmOutput.message;

    const parsedFlow = this.parseFlowOutput(outputText, regs);

    if (!parsedFlow || !parsedFlow.nodes || !parsedFlow.nodes.length) {
      return { success: false, error: 'LLM输出格式解析失败', raw: outputText };
    }

    const flowConflicts = await this.detectFlowConflicts(parsedFlow, regDetails);

    const task = await this.saveGenerationTask({
      task_type: existingFlowJson ? 'update' : 'generate',
      input_regulations: regs.map(r => ({ id: r.id, title: r.title })),
      generated_flow: parsedFlow,
      conflict_count: flowConflicts.length,
      prompt_text: prompt,
      llm_output: outputText.substring(0, 5000)
    });

    return {
      success: true,
      task_id: task.id,
      flow: parsedFlow,
      conflict_count: flowConflicts.length,
      conflicts: flowConflicts,
      message: `链路生成完成，检测到${flowConflicts.length}个潜在冲突，请人工审查确认`
    };
  },

  buildFlowPrompt({ typeName, priceInfo, regs, priorityContext, existingFlow }) {
    const typeNameStr = typeName;
    const priceInfoStr = priceInfo;

    // 如果有智能优先级上下文
    let contextText = '';
    let sortedRegs = regs;
    let conflictAlert = '';

    if (typeof priorityContext === 'object' && priorityContext.context) {
      contextText = priorityContext.context;
      sortedRegs = priorityContext.priority_list || regs;
      if (priorityContext.has_conflicts) {
        conflictAlert = `\n【⚠️ 法规冲突警告】\n检测到以下法规存在冲突，请在链路中标注并给出说明：\n`;
        conflictAlert += priorityContext.conflict_regulations.map(r => 
          `  - 《${r.title}》与上位法存在冲突`
        ).join('\n');
        conflictAlert += `\n建议在链路中标注冲突节点，提示用户咨询专业人员`;
      }
    } else if (typeof priorityContext === 'string') {
      contextText = priorityContext;
    }

    const regText = sortedRegs.map(r => {
      const tierLabel = r.priority_tier?.label || `优先级${r.priority_level || 5}`;
      return `[${r.hierarchy}]《${r.title}》(ID:${r.id}, ${tierLabel}, 情形匹配:${Math.round((r.situation_score || 0.5)*100)}%)\n${(r.content || '').substring(0, 800)}`;
    }).join('\n\n---\n');

    return `你是一个政府采购流程专家。请根据以下法规库，为【${typeNameStr}】（${priceInfoStr.label}）生成一条精确的采购流程链路。
${conflictAlert}
${contextText}

【采购金额条件】：${priceInfoStr.label}，即 ${priceInfoStr.threshold}的采购项目。
【采购方式】：${priceInfoStr.method}（由金额条件决定）。

【现有链路】（如有）：请分析现有链路，找出与新法规冲突或需要更新的地方
${existingFlow ? JSON.stringify(existingFlow, null, 2) : '无'}

【法规库】（按智能优先级排序）：
${regText}

【输出要求】：
请以严格的JSON格式输出采购流程链路，包含以下结构：
{
  "flow_name": "流程名称",
  "procurement_type": "${typeNameStr}",
  "price_range": "${priceInfoStr.label}",
  "summary": "流程概述（50字内）",
  "applicable_regulations": ["id1", "id2"],
  "nodes": [
    {
      "id": "node-001",
      "name": "节点名称",
      "type": "start/step/decision/end",
      "description": "节点描述（30字内）",
      "detail": "详细说明操作步骤",
      "owner_dept": "负责部门",
      "duration_days": 3,
      "required_docs": ["文件1", "文件2"],
      "regulations": ["id1", "id3"],
      "sort_order": 1,
      "decision_conditions": {
        "yes": "满足条件",
        "no": "不满足条件"
      },
      "next_nodes": ["node-002"]
    }
  ],
  "edge_relations": [
    {"from": "node-001", "to": "node-002", "condition": "审批通过后", "type": "NEXT"},
    {"from": "node-003", "to": "node-004", "condition": "≥200万元", "type": "NEXT"},
    {"from": "node-003", "to": "node-006", "condition": "＜200万元", "type": "ALTERNATIVE"}
  ]
}

【重要注意事项】：
1. 节点数控制在6-12个，根据采购方式和金额区间精准定制
2. 每个节点必须明确关联至少一条法规
3. 金额条件（如200万/100万/400万）必须与对应法规关联
4. type=decision的节点必须说明判断条件（金额/采购方式/特殊情况）
5. 严格按照优先级，上位法优先于下位法
6. JSON必须可直接解析，不要有额外文本`;
  },

  parseFlowOutput(text, regs) {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed.nodes || !Array.isArray(parsed.nodes)) return null;
      parsed.nodes = parsed.nodes.map((node, idx) => ({
        ...node,
        id: node.id || `gen-node-${Date.now()}-${idx}`
      }));

      // 法规ID映射：用标题相似度把LLM自创ID映射到真实数据库ID
      if (regs && regs.length > 0) {
        this.mapRegulationIds(parsed.nodes, regs);
      }

      return parsed;
    } catch (e) {
      console.error('链路JSON解析失败:', e.message);
      return null;
    }
  },

  /**
   * 将节点中的法规ID映射到真实数据库ID
   * LLM自创ID如 "1", "id1", "reg-001" 等 → 真实数据库ID
   */
  mapRegulationIds(nodes, regs) {
    // 建立法规文本库（标题+前500字内容）
    const regTextMap = new Map(regs.map(r => [String(r.id), r]));

    for (const node of nodes) {
      if (!regs || regs.length === 0) continue;

      // 策略：从 node.detail（LLM写的详细说明）中提取法规引用
      const nodeText = [
        node.detail || '',
        node.description || '',
        node.name || ''
      ].join(' ');

      // 提取法规名引用（匹配标题中的关键词）
      const matchedIds = this.extractRegulationsFromText(nodeText, regs);

      if (matchedIds.length > 0) {
        node.regulations = matchedIds;
      }
      // 如果什么都没匹配到，设为空数组（而不是用LLM的自创ID）
      if (!node.regulations || node.regulations.length === 0 ||
          (node.regulations.length === 1 && String(node.regulations[0]).match(/冒号|第.*条|ID|reg/i))) {
        // 兜底：找最相关的一条法规
        const best = this.findBestRegulationMatch(nodeText, regs);
        if (best) {
          node.regulations = [String(best.id)];
        } else {
          node.regulations = [];
        }
      }
    }
  },

  /**
   * 从文本中提取法规引用
   */
  extractRegulationsFromText(text, regs) {
    if (!text) return [];
    const matched = [];

    for (const reg of regs) {
      const title = reg.title || '';
      // 去掉书名号
      const plainTitle = title.replace(/《|》/g, '').trim();
      if (!plainTitle) continue;

      // 检查文本中是否提到了这个法规
      if (text.includes(title) || text.includes(plainTitle)) {
        matched.push(String(reg.id));
        continue;
      }

      // 检查是否提到法规简称（如"采购法"匹配"政府采购法"）
      const shortKw = plainTitle.replace(/法|条例|规定|办法/g, '').trim();
      if (shortKw.length >= 4 && (text.includes(shortKw + '法') || text.includes(shortKw))) {
        matched.push(String(reg.id));
      }
    }

    return [...new Set(matched)]; // 去重
  },

  /**
   * 找最匹配的法规
   */
  findBestRegulationMatch(llmId, regs) {
    const lid = String(llmId || '');
    if (!lid) return null;

    let best = null;
    let bestScore = 0;

    // 匹配策略
    for (const reg of regs) {
      const title = reg.title || '';
      const content = reg.content || '';
      let score = 0;

      // 1. 完全相等
      if (lid === String(reg.id) || lid === title) { score = 100; }
      // 2. lid是纯数字（对应数字ID）
      else if (/^\d+$/.test(lid) && lid === String(reg.id)) { score = 95; }
      // 3. lid包含法规名关键词
      else if (title.includes(lid) || lid.includes(title)) { score = 80; }
      // 4. "第X条"格式匹配 - 提取条款号找对应法规
      else {
        const clauseMatch = lid.match(/第([零一二二三四五六七八九十百0-9]+)条/);
        if (clauseMatch) {
          const cnNum = clauseMatch[1];
          const num = cnToNum(cnNum);
          // 检查这条法规内容中是否有这个条款号
          if (content.includes(`第${cnNum}条`) || content.includes(`第${num}条`)) {
            score = 60;
          }
        }
        // 5. 提取阿拉伯数字条款号
        const arMatch = lid.match(/第(\d+)条/);
        if (arMatch) {
          const numStr = arMatch[1];
          if (content.includes(`第${numStr}条`)) { score = Math.max(score, 50); }
        }
        // 6. 法规名简称匹配（如"采购法"匹配"政府采购法"）
        const shortKw = title.replace(/《|》|[律法规条例办法规定]/g, '').trim();
        if (shortKw && (lid.includes(shortKw) || shortKw.includes(lid))) { score = Math.max(score, 40); }
      }

      if (score > bestScore) { bestScore = score; best = reg; }
    }

    return bestScore >= 40 ? best : null;
  },

  async detectFlowConflicts(flow, regs) {
    const conflicts = [];
    const regMap = new Map(regs.map(r => [String(r.id), r]));

    for (const node of (flow.nodes || [])) {
      if (!node.regulations?.length) continue;
      for (const regId of node.regulations) {
        const reg = regMap.get(regId);
        if (!reg) {
          conflicts.push({
            type: 'missing_regulation',
            node_id: node.id,
            node_name: node.name,
            message: `节点"${node.name}"引用了不存在的法规: ${regId}`
          });
        }
      }
      if (node.decision_conditions && node.name.includes('金额')) {
        const hasAmountReg = (node.regulations || []).some(rid => {
          const r = regMap.get(String(rid));
          return r && (r.content || '').includes('万元');
        });
        if (!hasAmountReg) {
          conflicts.push({
            type: 'missing_amount_rule',
            node_id: node.id,
            node_name: node.name,
            message: `金额判断节点"${node.name}"缺少具体金额规定来源`
          });
        }
      }
    }
    return conflicts;
  },

  async getRegulationDetails(ids) {
    if (!ids.length) return [];
    const pool = await getPool();
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await pool.execute(
      `SELECT r.*, ph.level_value as hierarchy_rank
       FROM regulations r
       LEFT JOIN priority_hierarchy ph ON r.hierarchy COLLATE utf8mb4_unicode_ci = ph.level_name
       WHERE r.id IN (${placeholders}) AND r.status = 'active'`,
      ids
    );
    return rows;
  },

  async saveGenerationTask(taskData) {
    const pool = await getPool();
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO flow_generation_tasks 
       (id, task_type, input_regulations, generated_flow, conflict_count, task_status, prompt_text, llm_output, created_at)
       VALUES (?, ?, ?, ?, ?, 'conflict_review', ?, ?, NOW())`,
      [
        id,
        taskData.task_type,
        JSON.stringify(taskData.input_regulations),
        JSON.stringify(taskData.generated_flow),
        taskData.conflict_count || 0,
        taskData.prompt_text || '',
        taskData.llm_output || ''
      ]
    );
    return { id, ...taskData };
  },

  async applyGeneratedFlow(taskId, reviewedBy) {
    const pool = await getPool();
    const [tasks] = await pool.execute(
      `SELECT * FROM flow_generation_tasks WHERE id = ?`,
      [taskId]
    );
    if (!tasks.length) throw new Error('任务不存在');
    const task = tasks[0];
    const generatedFlow = typeof task.generated_flow === 'string'
      ? JSON.parse(task.generated_flow)
      : task.generated_flow;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const procType = generatedFlow.procurement_type || 'general';
      await conn.execute(
        `DELETE FROM node_relationships WHERE from_node_id IN 
         (SELECT id FROM process_nodes WHERE category = ?)`,
        [procType]
      );
      await conn.execute(
        `DELETE FROM process_nodes WHERE category = ?`,
        [procType]
      );

      const nodeIdMap = new Map();
      for (const node of (generatedFlow.nodes || [])) {
        const newId = uuidv4();
        nodeIdMap.set(node.id, newId);
        await conn.execute(
          `INSERT INTO process_nodes 
           (id, name, type, description, required_docs, owner_dept, duration_days, regulations, sort_order, category, applicable_types)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId,
            node.name,
            node.type || 'step',
            node.detail || node.description || '',
            JSON.stringify(node.required_docs || []),
            node.owner_dept || '',
            node.duration_days || 0,
            JSON.stringify(node.regulations || []),
            node.sort_order || 0,
            procType,
            procType
          ]
        );
      }

      for (const edge of (generatedFlow.edge_relations || [])) {
        const newFromId = nodeIdMap.get(edge.from) || edge.from;
        const newToId = nodeIdMap.get(edge.to) || edge.to;
        await conn.execute(
          `INSERT INTO node_relationships (id, from_node_id, to_node_id, relationship_type, condition_text)
           VALUES (?, ?, ?, ?, ?)`,
          [uuidv4(), newFromId, newToId, edge.type || 'NEXT', edge.condition || '']
        );
      }

      await conn.execute(
        `UPDATE flow_generation_tasks 
         SET task_status = 'applied', reviewed_by = ?, updated_at = NOW() 
         WHERE id = ?`,
        [reviewedBy, taskId]
      );

      await conn.commit();
      return { success: true, node_count: generatedFlow.nodes?.length || 0 };
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  async getGenerationTasks(status = null) {
    const pool = await getPool();
    let sql = `SELECT id, task_type, task_status, conflict_count, created_at, reviewed_by, review_note FROM flow_generation_tasks`;
    if (status) sql += ` WHERE task_status = '${status}'`;
    sql += ` ORDER BY created_at DESC LIMIT 20`;
    const [rows] = await pool.execute(sql);
    return rows;
  }
};

export default flowGenerator;
