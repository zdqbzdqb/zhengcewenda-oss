import mysql from 'mysql2/promise';

const dbConfig = {
  host: 'localhost',
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide',
  charset: 'utf8mb4'
};

const nodes = {
  'method-open_bidding': [
    { id: 'open-001', name: '采购需求提出', type: 'start', description: '需求部门根据工作需要提出采购需求，填写采购申请表，说明采购内容、数量、预算金额。', docs: '["采购申请表", "需求说明书", "预算依据"]', dept: '需求部门', days: 3, sort: 1, risk: '注意核实采购必要性，避免超标采购或重复采购。' },
    { id: 'open-002', name: '采购计划编制', type: 'step', description: '采购部门汇总各需求部门采购申请，编制年度/季度采购计划，报分管领导审批。', docs: '["采购计划表", "需求汇总清单"]', dept: '采购部门', days: 5, sort: 2, risk: '确保采购计划与年度预算一致，注意审批流程完整性。' },
    { id: 'open-003', name: '采购方式审批', type: 'decision', description: '根据采购金额（≥限额标准）确定采用公开招标方式。', docs: '["采购方式审批表"]', dept: '采购部门/分管领导', days: 3, sort: 3, risk: '达到公开招标限额标准的项目必须公开招标，不得拆分项目规避招标。' },
    { id: 'open-004', name: '招标文件编制', type: 'step', description: '根据采购需求编制招标文件，包括采购需求、技术参数、商务条款、评标办法等。', docs: '["招标文件", "采购需求书", "技术规格书", "合同范本"]', dept: '采购部门', days: 7, sort: 4, risk: '招标文件不得设定倾向性或排他性条款，技术参数应符合国家标准。' },
    { id: 'open-005', name: '招标公告发布', type: 'step', description: '在指定媒体（中国政府采购网）发布招标公告，公告期≥20日。', docs: '["招标公告", "招标文件"]', dept: '采购部门', days: 1, sort: 5, risk: '注意公告发布媒体的合规性，公告期不得少于法定20天。' },
    { id: 'open-006', name: '供应商投标', type: 'step', description: '潜在供应商获取招标文件并编制投标文件，在规定时间内递交。', docs: '["投标文件"]', dept: '供应商', days: 20, sort: 6, risk: '确保投标人资质审查严格，防止围标串标行为。' },
    { id: 'open-007', name: '开标评标', type: 'step', description: '在规定时间和地点公开开标，组织评标委员会按招标文件规定的评标办法评审。', docs: '["开标记录", "评标报告"]', dept: '采购部门', days: 2, sort: 7, risk: '评标委员会成员应独立评审，不得泄露评审情况。' },
    { id: 'open-008', name: '中标公示', type: 'step', description: '评标结束后，在原公告媒体公示中标结果，公示期≥1个工作日。', docs: '["中标公示", "评标报告"]', dept: '采购部门', days: 1, sort: 8, risk: '中标结果公示应及时，接受社会监督。' },
    { id: 'open-009', name: '合同签订', type: 'step', description: '中标通知书发出后30日内，与中标供应商签订采购合同。', docs: '["采购合同", "中标通知书"]', dept: '需求部门/采购部门', days: 10, sort: 9, risk: '合同内容应与招标文件和中标文件一致，不得擅自变更实质内容。' },
    { id: 'open-010', name: '合同履约', type: 'step', description: '供应商按合同约定提供货物/服务/工程，需求部门进行验收。', docs: '["到货验收单"]', dept: '需求部门/供应商', days: 30, sort: 10, risk: '加强合同履约监管，确保供应商按约定履行。' },
    { id: 'open-011', name: '最终验收', type: 'step', description: '采购项目完成后，组织最终验收，出具验收报告，作为付款依据。', docs: '["验收报告", "验收清单"]', dept: '需求部门/采购部门', days: 5, sort: 11, risk: '验收应严格按照合同和招标文件要求进行。' },
    { id: 'open-012', name: '资金支付', type: 'end', description: '凭验收报告、发票等凭证，按合同约定办理付款手续。', docs: '["验收报告", "发票", "付款申请"]', dept: '财务部门', days: 7, sort: 12, risk: '资金支付须符合国库集中支付规定，确保手续完备。' },
  ],
  'method-competitive_negotiation': [
    { id: 'cn-001', name: '采购需求提出', type: 'start', description: '需求部门根据工作需要提出采购需求，填写采购申请表。', docs: '["采购申请表", "需求说明书", "预算依据"]', dept: '需求部门', days: 3, sort: 1, risk: '注意核实采购必要性，确保需求明确。' },
    { id: 'cn-002', name: '采购计划编制', type: 'step', description: '采购部门汇总采购申请，编制采购计划。', docs: '["采购计划表"]', dept: '采购部门', days: 5, sort: 2, risk: '确保采购计划合规，预算金额准确。' },
    { id: 'cn-003', name: '采购方式审批', type: 'decision', description: '根据项目特点确定采用竞争性谈判方式。', docs: '["采购方式审批表", "专家论证意见"]', dept: '采购部门/分管领导', days: 3, sort: 3, risk: '竞争性谈判须经审批，不得以化整为零规避公开招标。' },
    { id: 'cn-004', name: '谈判文件编制', type: 'step', description: '编制谈判文件，包括采购需求、谈判程序、评审标准等。', docs: '["谈判文件", "采购需求书"]', dept: '采购部门', days: 5, sort: 4, risk: '谈判文件应明确谈判内容和评审标准，不得设定歧视性条款。' },
    { id: 'cn-005', name: '邀请供应商', type: 'step', description: '从符合相应资格的供应商中确定不少于3家参加谈判。', docs: '["供应商邀请书", "资格审查表"]', dept: '采购部门', days: 3, sort: 5, risk: '确保邀请的供应商不少于3家，资格审查应严格。' },
    { id: 'cn-006', name: '谈判与报价', type: 'step', description: '与供应商逐一谈判，供应商在规定时间内提交最终报价。', docs: '["谈判记录", "最终报价"]', dept: '采购部门', days: 7, sort: 6, risk: '谈判应公平对待各供应商，谈判内容不得泄露给其他供应商。' },
    { id: 'cn-007', name: '评审与确定', type: 'step', description: '根据符合采购需求、质量和服务相等且报价最低的原则确定成交供应商。', docs: '["评审报告", "成交确认书"]', dept: '采购部门', days: 2, sort: 7, risk: '成交供应商确定应遵循最低价原则，评审过程应记录完整。' },
    { id: 'cn-008', name: '成交公告', type: 'step', description: '在指定媒体发布成交公告。', docs: '["成交公告"]', dept: '采购部门', days: 1, sort: 8, risk: '成交公告应及时发布，接受社会监督。' },
    { id: 'cn-009', name: '合同签订', type: 'step', description: '与成交供应商签订采购合同。', docs: '["采购合同", "成交通知书"]', dept: '需求部门/采购部门', days: 10, sort: 9, risk: '合同内容应与谈判文件和成交文件一致。' },
    { id: 'cn-010', name: '合同履约', type: 'step', description: '供应商按合同约定履行，需求部门进行验收。', docs: '["到货验收单"]', dept: '需求部门/供应商', days: 30, sort: 10, risk: '加强履约管理，确保供应商按约定履行。' },
    { id: 'cn-011', name: '最终验收', type: 'step', description: '采购项目完成后组织最终验收。', docs: '["验收报告"]', dept: '需求部门/采购部门', days: 5, sort: 11, risk: '验收应严格按照合同要求进行。' },
    { id: 'cn-012', name: '资金支付', type: 'end', description: '按合同约定办理付款手续。', docs: '["验收报告", "发票", "付款申请"]', dept: '财务部门', days: 7, sort: 12, risk: '资金支付须符合国库集中支付规定。' },
  ],
  'method-inquiry': [
    { id: 'inq-001', name: '采购需求提出', type: 'start', description: '需求部门提出采购需求，填写采购申请表。', docs: '["采购申请表", "预算依据"]', dept: '需求部门', days: 2, sort: 1, risk: '询价适用于规格标准统一、价格变化幅度小的货物采购。' },
    { id: 'inq-002', name: '采购计划编制', type: 'step', description: '采购部门汇总编制采购计划。', docs: '["采购计划表"]', dept: '采购部门', days: 3, sort: 2, risk: '确保采购预算与年度计划一致。' },
    { id: 'inq-003', name: '采购方式审批', type: 'decision', description: '确定采用询价采购方式。', docs: '["采购方式审批表"]', dept: '采购部门', days: 2, sort: 3, risk: '询价采购适用于小额标准化货物，不得滥用。' },
    { id: 'inq-004', name: '询价文件编制', type: 'step', description: '编制询价文件，明确采购需求和询价程序。', docs: '["询价文件"]', dept: '采购部门', days: 3, sort: 4, risk: '询价文件应明确规格型号和数量要求。' },
    { id: 'inq-005', name: '询价邀请', type: 'step', description: '向不少于3家供应商发出询价邀请。', docs: '["询价邀请函"]', dept: '采购部门', days: 3, sort: 5, risk: '询价对象应不少于3家，确保竞争性。' },
    { id: 'inq-006', name: '报价与评审', type: 'step', description: '供应商报价，采购部门根据符合需求且报价最低原则确定成交供应商。', docs: '["报价单", "评审记录"]', dept: '采购部门', days: 5, sort: 6, risk: '应严格按照最低价原则确定成交供应商。' },
    { id: 'inq-007', name: '成交公告', type: 'step', description: '发布成交公告。', docs: '["成交公告"]', dept: '采购部门', days: 1, sort: 7, risk: '成交公告应及时发布。' },
    { id: 'inq-008', name: '合同签订', type: 'step', description: '与成交供应商签订采购合同。', docs: '["采购合同"]', dept: '需求部门', days: 5, sort: 8, risk: '合同内容应与询价文件一致。' },
    { id: 'inq-009', name: '合同履约', type: 'step', description: '供应商按合同履行。', docs: '["到货验收单"]', dept: '需求部门', days: 15, sort: 9, risk: '做好验收工作。' },
    { id: 'inq-010', name: '最终验收', type: 'step', description: '组织最终验收。', docs: '["验收报告"]', dept: '需求部门', days: 3, sort: 10, risk: '验收应严格按合同进行。' },
    { id: 'inq-011', name: '资金支付', type: 'end', description: '按合同约定办理付款。', docs: '["验收报告", "发票", "付款申请"]', dept: '财务部门', days: 5, sort: 11, risk: '付款须符合财务规定。' },
  ],
  'method-single_source': [
    { id: 'ss-001', name: '采购需求提出', type: 'start', description: '需求部门提出采购需求，说明单一来源采购的理由。', docs: '["采购申请表", "单一来源理由说明"]', dept: '需求部门', days: 3, sort: 1, risk: '单一来源采购必须有充分理由，如唯一供应商、紧急采购等。' },
    { id: 'ss-002', name: '采购计划编制', type: 'step', description: '采购部门编制采购计划。', docs: '["采购计划表"]', dept: '采购部门', days: 3, sort: 2, risk: '确认单一来源采购的合理性。' },
    { id: 'ss-003', name: '采购方式审批', type: 'decision', description: '审批单一来源采购方式。', docs: '["采购方式审批表", "专家论证意见"]', dept: '采购部门/分管领导', days: 5, sort: 3, risk: '单一来源采购须经过严格的审批和论证程序。' },
    { id: 'ss-004', name: '公示', type: 'step', description: '在指定媒体发布单一来源采购公示，公示期≥5个工作日。', docs: '["单一来源公示"]', dept: '采购部门', days: 5, sort: 4, risk: '公示期不得少于5个工作日，接受社会监督。' },
    { id: 'ss-005', name: '协商与谈判', type: 'step', description: '与唯一供应商进行协商谈判，确定价格和合同条款。', docs: '["协商记录", "价格谈判记录"]', dept: '采购部门', days: 7, sort: 5, risk: '应确保价格合理，防止供应商利用垄断地位抬高价格。' },
    { id: 'ss-006', name: '确定供应商', type: 'step', description: '确定成交供应商。', docs: '["成交确认书"]', dept: '采购部门', days: 2, sort: 6, risk: '成交确认应记录完整。' },
    { id: 'ss-007', name: '合同签订', type: 'step', description: '与供应商签订采购合同。', docs: '["采购合同"]', dept: '需求部门', days: 5, sort: 7, risk: '合同内容应公平合理。' },
    { id: 'ss-008', name: '合同履约', type: 'step', description: '供应商按合同履行。', docs: '["到货验收单"]', dept: '需求部门', days: 20, sort: 8, risk: '加强履约监管。' },
    { id: 'ss-009', name: '最终验收', type: 'step', description: '组织最终验收。', docs: '["验收报告"]', dept: '需求部门', days: 3, sort: 9, risk: '验收应严格按合同进行。' },
    { id: 'ss-010', name: '资金支付', type: 'end', description: '按合同约定办理付款。', docs: '["验收报告", "发票", "付款申请"]', dept: '财务部门', days: 5, sort: 10, risk: '付款须符合财务规定。' },
  ],
  'method-invited_bidding': [
    { id: 'it-001', name: '采购需求提出', type: 'start', description: '需求部门根据工作需要提出采购需求，填写采购申请表。', docs: '["采购申请表", "需求说明书", "预算依据"]', dept: '需求部门', days: 3, sort: 1, risk: '注意核实采购必要性，确保邀请招标符合法定条件。' },
    { id: 'it-002', name: '采购计划编制', type: 'step', description: '采购部门汇总各需求部门采购申请，编制采购计划。', docs: '["采购计划表", "需求汇总清单"]', dept: '采购部门', days: 5, sort: 2, risk: '确保采购计划与年度预算一致。' },
    { id: 'it-003', name: '采购方式审批', type: 'decision', description: '根据项目特点确定采用邀请招标方式。', docs: '["采购方式审批表"]', dept: '采购部门/分管领导', days: 3, sort: 3, risk: '邀请招标须符合法定条件，不得以邀请招标规避公开招标。' },
    { id: 'it-004', name: '招标文件编制', type: 'step', description: '根据采购需求编制招标文件，包括采购需求、技术参数、评标办法等。', docs: '["招标文件", "采购需求书", "技术规格书"]', dept: '采购部门', days: 7, sort: 4, risk: '招标文件不得设定倾向性或排他性条款。' },
    { id: 'it-005', name: '邀请投标人', type: 'step', description: '向不少于3家特定供应商发出投标邀请。', docs: '["投标邀请函", "招标文件"]', dept: '采购部门', days: 3, sort: 5, risk: '被邀请的供应商应不少于3家，且具备相应资质。' },
    { id: 'it-006', name: '供应商投标', type: 'step', description: '被邀请的供应商编制并递交投标文件。', docs: '["投标文件"]', dept: '供应商', days: 15, sort: 6, risk: '确保投标文件密封递交，防止信息泄露。' },
    { id: 'it-007', name: '开标评标', type: 'step', description: '组织评标委员会按招标文件规定的评标办法评审。', docs: '["开标记录", "评标报告"]', dept: '采购部门', days: 2, sort: 7, risk: '评标委员会成员应独立评审，不得泄露评审情况。' },
    { id: 'it-008', name: '中标公示', type: 'step', description: '评标结束后，公示中标结果。', docs: '["中标公示", "评标报告"]', dept: '采购部门', days: 1, sort: 8, risk: '中标结果公示应及时，接受社会监督。' },
    { id: 'it-009', name: '合同签订', type: 'step', description: '中标通知书发出后30日内，与中标供应商签订采购合同。', docs: '["采购合同", "中标通知书"]', dept: '需求部门/采购部门', days: 10, sort: 9, risk: '合同内容应与招标文件和中标文件一致。' },
    { id: 'it-010', name: '合同履约', type: 'step', description: '供应商按合同约定履行，需求部门进行验收。', docs: '["到货验收单"]', dept: '需求部门/供应商', days: 30, sort: 10, risk: '加强合同履约监管。' },
    { id: 'it-011', name: '最终验收', type: 'step', description: '采购项目完成后，组织最终验收。', docs: '["验收报告", "验收清单"]', dept: '需求部门/采购部门', days: 5, sort: 11, risk: '验收应严格按照合同和招标文件要求进行。' },
    { id: 'it-012', name: '资金支付', type: 'end', description: '凭验收报告、发票等凭证，按合同约定办理付款手续。', docs: '["验收报告", "发票", "付款申请"]', dept: '财务部门', days: 7, sort: 12, risk: '资金支付须符合国库集中支付规定。' },
  ],
};

async function seed() {
  const conn = await mysql.createConnection(dbConfig);
  try {
    await conn.execute('DELETE FROM node_relationships');
    await conn.execute('DELETE FROM process_nodes');

    for (const [category, items] of Object.entries(nodes)) {
      for (const item of items) {
        await conn.execute(
          `INSERT INTO process_nodes (id, name, type, description, required_docs, owner_dept, duration_days, sort_order, category, risk_description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, item.name, item.type, item.description, item.docs, item.dept, item.days, item.sort, category, item.risk]
        );
      }
    }

    console.log(`✅ Seeded ${Object.values(nodes).flat().length} nodes across ${Object.keys(nodes).length} categories`);
  } finally {
    await conn.end();
  }
}

seed();
