/**
 * 知识库构建工具
 */
import { getPool } from '../models/mysqlModel.js';

const METHOD_REGULATIONS = {
  open_tender: "[公开招标适用条件] 采购人采购货物或服务应当采用公开招标方式，具体数额标准由国务院或地方政府规定。\n[公开招标流程] 招标公告发布（≥20日）→投标报名→开标评标→中标公示（≥3日）→签订合同\n[评标委员会] 由采购人代表和有关专家共5人以上的单数组成，其中专家人数不得少于成员总数的2/3。\n[废标情形] 符合专业条件供应商不足3家、出现违法影响公正、全部报价超预算、任务取消。",
  invite_tender: "[邀请招标适用条件] （一）具有特殊性，只能从有限范围供应商处采购的；（二）采用公开招标费用占项目总价值比例过大的。\n[邀请招标程序] 采购人编制招标文件→向特定供应商发出投标邀请书→供应商递交投标文件→开标评标→定标→签订合同。",
  competitive_negotiation: "[竞争性谈判适用条件] （一）招标后没有供应商投标或没有合格标的；（二）技术复杂或性质特殊不能确定详细规格；（三）采用招标所需时间不能满足紧急需要；（四）不能事先计算出价格总额。\n[谈判小组] 由采购人代表和有关专家共3人以上的单数组成，专家人数不得少于成员总数的2/3。\n[谈判程序] 谈判小组所有成员集中与单一供应商分别进行谈判。任何一方不得透露其他供应商的技术资料、价格。\n[成交原则] 符合采购需求，质量和服务相等且报价最低。",
  single_source: "[单一来源适用条件] （一）只能从唯一供应商处采购的；（二）发生了不可预见的紧急情况；（三）保证原有采购项目一致性需要继续从原供应商处添购（不超过原合同金额10%）。\n[唯一性论证] 须提供唯一供应商的证明材料，包括专利、专有技术说明。\n[审批要求] 采购人须向同级财政部门申报单一来源采购申请。\n[协商程序] 采购人与供应商在保证采购项目质量和双方商定合理价格的基础上进行采购。",
  inquiry: "[询价采购适用条件] 采购的货物规格、标准统一、现货货源充足且价格变化幅度小。\n[询价小组] 由采购人代表和有关专家共3人以上的单数组成，专家人数不得少于成员总数的2/3。\n[供应商确定] 从符合资格条件的供应商名单中确定不少于3家，并向其发出询价通知书。\n[报价要求] 被询价的供应商一次报出不得更改的价格。\n[成交原则] 符合采购需求，质量和服务相等且报价最低。"
};

export async function buildKnowledgeContext(procurementType, procurementMethod) {
  const pool = await getPool();
  const typeKeywords = {
    goods: ['物资', '货物', '办公', '设备', '产品'],
    service: ['服务', '咨询', '培训', '运维'],
    engineering: ['工程', '施工', '装修', '维修', '建筑'],
    it: ['IT', '软件', '硬件', '网络', '信息化'],
    office: ['办公', '文具', '印刷']
  }[procurementType] || [];

  const primary = typeKeywords[0] || procurementType;

  try {
    const [rows] = await pool.execute(
      "SELECT question, LEFT(answer, 400) as answer, category FROM knowledge_base WHERE import_session IS NOT NULL AND (question LIKE ? OR category LIKE ? OR answer LIKE ?) ORDER BY char_count DESC LIMIT 5",
      [`%${primary}%`, `%${primary}%`, `%${primary}%`]
    );

    const kbPart = rows.length > 0
      ? rows.map(r => `[${r.question}]（${r.category}）\n${r.answer}`).join('\n\n')
      : '';

    const methodPart = METHOD_REGULATIONS[procurementMethod] || '';
    const typePart = `[${procurementType}类采购] ${typeKeywords.join('、')}相关采购项目的特点和注意事项。`;

    return [methodPart, kbPart, typePart].filter(Boolean).join('\n\n');
  } catch (e) {
    return METHOD_REGULATIONS[procurementMethod] || `[${procurementType} ${procurementMethod}]`;
  }
}

async function generateSingleFlow(typeObj, methodObj, knowledgeCtx) {
  const pool = await getPool();
  const typeName = typeObj.name;
  const methodName = methodObj.name;
  const methodCode = methodObj.code || methodObj.id;
  const typeKey = typeObj.code;

  // 从数据库读取金额阈值（methodObj.amount_threshold 格式: {goods: "≥200万元", ...}）
  const amountThreshold = (methodObj.amount_threshold && typeof methodObj.amount_threshold === 'object')
    ? methodObj.amount_threshold
    : {};
  const amountInfo = amountThreshold[typeKey] || '参照公司采购管理办法';

  const methodSteps = {
    open_tender: '1.编制招标文件→2.发布招标公告（>=20日）→3.投标报名→4.开标评标→5.中标公示（>=3日）→6.发出中标通知书→7.签订合同',
    invite_tender: '1.编制招标文件→2.向特定供应商发出投标邀请书→3.供应商递交投标文件→4.开标评标→5.定标→6.发出中标通知书→7.签订合同',
    competitive_negotiation: '1.成立谈判小组（3人+，专家>=2/3）→2.制定谈判文件→3.邀请>=3家供应商→4.逐一谈判→5.供应商最后报价→6.确定成交供应商→7.签订合同',
    single_source: '1.唯一性论证→2.财政部门审批→3.单一来源采购公示→4.与供应商协商谈判→5.签订合同',
    inquiry: '1.成立询价小组（3人+）→2.确定>=3家供应商名单→3.发出询价通知书→4.供应商一次报出不得更改的价格→5.比较价格→6.确定成交供应商→7.签订合同'
  }[methodCode] || '';

    const DEPT_INFO = `【核心部门角色定义】（每个采购步骤必须明确填写owner_dept字段）
需求部门（业务处室/使用部门）：采购需求发起方，负责提出采购需求、确认技术参数、参与验收
采购部门（采购中心/采购办）：采购流程组织执行者，负责编制采购文件、发布公告、组织评标、签订合同
财务部门（财务处/财务部）：预算和资金管理，负责预算审核、合同财务审批、付款复核
法务部门（法务处/法律合规部）：合法性审核，负责采购文件法律条款审查、合同法律审核
评标委员会（评审小组/评标专家库）：由采购人代表和专家组成，负责开标评标，出具评标报告
监察部门（纪检/审计/监察处）：对采购活动依法合规进行全流程监督
供应商（中标/成交供应商）：参与投标/报价、签订合同、履约供货
分管领导（局长/主任/分管副总）：审批重大采购事项、签批合同

【多部门协作规则】
1. owner_dept只填主要责任部门和配合部门，用"/"分隔，如"采购部门/法务部门"
2. 不得将所有节点都归到"采购部门"——需求确认由需求部门主导，预算审核由财务部门主导，评标由评标委员会主导
3. required_docs必须填写实际所需资料清单，不能为空数组
4. 每个步骤的duration_days填写实际工作日数`;

  const prompt = `你是一个企业采购流程专家。请为【${typeName}】（${methodName}，金额${amountInfo}）生成精确采购流程。

${DEPT_INFO}

【采购类型】：${typeName}
【采购方式】：${methodName}
【金额条件】：${amountInfo}

【参考知识】：
${knowledgeCtx}

【重要约束】：
1.严格按${methodName}的专属流程生成步骤，不要编造步骤：
${methodSteps}
2.节点数6-10个
3.每个节点的owner_dept必须体现真实多部门协作，禁止全部填"采购部门"
4.节点名称要具体准确，如"需求部门确认采购需求"、"采购部门编制招标文件"、"财务部门预算审核"、"评标委员会组织开标评标"、"法务部门合同法律审核"
5.required_docs填写本步骤所需的具体资料名称，不能为空数组
6.公开招标和邀请招标的评标环节由评标委员会主导；竞争性谈判由谈判小组主导；询价采购由询价小组主导；单一来源采购必须包含财政部门审批

输出严格JSON（不要有任何其他文字）：
{
  "flow_name": "${typeName} - ${methodName} 流程",
  "summary": "${typeName}采用${methodName}采购的完整流程",
  "nodes": [
    {"id": "n1", "name": "开始", "type": "start", "description": "开始办理采购", "detail": "开始", "owner_dept": "需求部门", "duration_days": 1, "required_docs": [], "sort_order": 1, "next_nodes": ["n2"]},
    {"id": "n2", "name": "需求部门确认采购需求并制定技术参数", "type": "step", "description": "需求部门提出采购需求、确认技术参数和规格", "detail": "需求部门确认采购需求并制定技术参数", "owner_dept": "需求部门", "duration_days": 3, "required_docs": ["采购需求申请表", "技术参数要求", "项目预算"], "sort_order": 2, "next_nodes": ["n3"]},
    {"id": "n3", "name": "结束", "type": "end", "description": "采购流程完成", "detail": "完成", "owner_dept": "采购部门", "duration_days": 1, "required_docs": [], "sort_order": 3, "next_nodes": []}
  ]
}`;

  try {
    const { ragService } = await import('./ragService.js');
    const llmResult = await ragService.callLLM(prompt);
    const text = typeof llmResult === 'string' ? llmResult : llmResult.message;
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error(`[generateSingleFlow] LLM JSON解析失败: ${text.substring(0, 100)}`);
      return { success: false, error: 'JSON解析失败', raw: text.substring(0, 100) };
    }

    const flow = JSON.parse(jsonMatch[0]);
    const nodes = flow.nodes || [];

    console.log(`[generateSingleFlow] ${typeName}×${methodName} LLM返回${nodes.length}个节点，准备写入数据库`);

    // 1. 标记旧链路为历史（is_current=0），获取下一版本号
    const [oldRows] = await pool.execute(
      `SELECT MAX(version) as max_ver FROM process_nodes WHERE category = ? AND JSON_EXTRACT(applicable_types, '$[0]') = ?`,
      ['method-' + (methodObj.code || methodObj.id), typeObj.id]
    );
    const nextVersion = ((oldRows[0]?.max_ver) || 0) + 1;
    await pool.execute(
      `UPDATE process_nodes SET is_current = 0 WHERE category = ? AND JSON_EXTRACT(applicable_types, '$[0]') = ? AND is_current = 1`,
      ['method-' + (methodObj.code || methodObj.id), typeObj.id]
    );

    // 2. 批量插入新链路（is_current=1, version=nextVersion）
    const cat = 'method-' + (methodObj.code || methodObj.id);
    for (const node of nodes) {
      const sortVal = node.sort_order || 1;
      const nodeId = `${typeObj.id}_${methodObj.id}_s${sortVal}`;
      await pool.execute(
        `INSERT INTO process_nodes (id, name, type, description, owner_dept, duration_days, required_docs, sort_order, category, applicable_types, is_current, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          nodeId,
          (node.name || '未命名').substring(0, 100),
          node.type || 'step',
          (node.description || '').substring(0, 500),
          node.owner_dept || '',
          node.duration_days || 0,
          JSON.stringify(node.required_docs || []),
          sortVal,
          cat,
          JSON.stringify([typeObj.id]),
          nextVersion
        ]
      );
      console.log(`[generateSingleFlow]   写入节点: ${nodeId} = ${node.name} (v${nextVersion})`);
    }

    console.log(`[generateSingleFlow] ${typeName}×${methodName} 完成，${nodes.length}个节点已写入数据库`);
    return { success: true, nodeCount: nodes.length, flowName: flow.flow_name };
  } catch (e) {
    console.error(`[generateSingleFlow] ${typeName}×${methodName} 异常: ${e.message}`);
    return { success: false, error: e.message };
  }
}

export async function autoGenerateAllFlows(progressCallback, taskId) {
  console.log('[autoGenerateAllFlows] 开始生成链路...');
  const { procurementTypeRepository, procurementMethodRepository } = await import('../models/procurementModel.js');
  const results = [];

  const types = await procurementTypeRepository.getAll();
  const methods = await procurementMethodRepository.getAll();
  console.log(`[autoGenerateAllFlows] 获取到 ${types.length} 个类型, ${methods.length} 个方式`);

  const total = types.length * methods.length;
  let current = 0;

  for (const t of types) {
    for (const m of methods) {
      current++;
      const pct = Math.round((current / total) * 100);
      console.log(`\n[autoGenerateAllFlows] ===== [${current}/${total}] ${t.name} × ${m.name} =====`);

      if (progressCallback) {
        progressCallback({ current, total, percent: pct, typeName: t.name, methodName: m.name });
      }
      // 写入数据库进度字段，供前端轮询
      if (taskId) {
        const { updateImportTask } = await import('./wordImportService.js');
        await updateImportTask(taskId, { flowGenerationProgress: pct, flowGenerationCurrent: current });
      }

      try {
        const knowledgeCtx = await buildKnowledgeContext(t.id, m.code);
        console.log(`[autoGenerateAllFlows] 上下文长度: ${knowledgeCtx.length}字符`);
        const flowResult = await generateSingleFlow(t, m, knowledgeCtx);
        console.log(`[autoGenerateAllFlows] 结果:`, JSON.stringify(flowResult));

        results.push({
          type: t.id,
          typeName: t.name,
          method: m.id,
          methodName: m.name,
          ...flowResult
        });
      } catch (e) {
        console.error(`[autoGenerateAllFlows] 异常: ${e.message}`);
        results.push({ type: t.id, typeName: t.name, method: m.id, methodName: m.name, success: false, error: e.message });
      }
    }
  }

  console.log('\n[autoGenerateAllFlows] 全部完成!');
  const success = results.filter(r => r.success).length;
  console.log(`[autoGenerateAllFlows] 成功: ${success}/${results.length}`);
  results.forEach(r => {
    if (r.success) {
      console.log(`  ✅ ${r.typeName}×${r.methodName}: ${r.nodeCount}个节点`);
    } else {
      console.log(`  ❌ ${r.typeName}×${r.methodName}: ${r.error}`);
    }
  });

  return results;
}

export default { buildKnowledgeContext, autoGenerateAllFlows };
