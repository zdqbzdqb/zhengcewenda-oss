import mysql from 'mysql2/promise';

const riskData = {
  // ===== 公开招标 =====
  'open_tender': [
    { name: '开始', risk: '' },
    { name: '需求部门确认采购需求并制定技术参数', risk: '需求描述不清导致招标范围模糊，可能造成后续变更或争议。建议明确技术参数和验收标准。' },
    { name: '采购部门编制招标文件', risk: '招标文件条款不完整或存在倾向性描述，可能引发质疑投诉。需确保公平竞争原则。' },
    { name: '发布招标公告（≥20日）', risk: '公告期限不足20日违反法规要求，可能导致招标无效。必须保证法定公示期。' },
    { name: '投标报名及资格审查', risk: '资格审查标准不一致可能排除合格供应商。需严格按照招标文件载明的资格条件审查。' },
    { name: '开标评标', risk: '评标过程不透明或评标委员会组成不合规，可能影响结果公正性。全程需有监督记录。' },
    { name: '中标公示（≥3日）', risk: '公示期间收到质疑未及时处理，可能影响合同签订进度。需建立快速响应机制。' },
    { name: '发出中标通知书', risk: '通知书内容与实际中标结果不一致，可能引发法律纠纷。需仔细核对信息。' },
    { name: '签订合同', risk: '合同条款与招标文件不一致，可能违反政府采购法。必须确保合同与招投标文件一致。' },
    { name: '结束', risk: '' },
  ],

  // ===== 邀请招标 =====
  'invite_tender': [
    { name: '开始', risk: '' },
    { name: '需求部门确认采购需求并制定技术参数', risk: '技术参数设置过于特定可能限制竞争范围。应确保参数具有广泛适用性。' },
    { name: '采购部门编制招标文件并确定邀请供应商名单', risk: '邀请名单选择不当可能导致优质供应商遗漏。建议建立供应商库并定期更新。' },
    { name: '向特定供应商发出投标邀请书', risk: '邀请书发送确认不到位可能导致供应商未收到通知。需保留送达凭证。' },
    { name: '供应商递交投标文件', risk: '投标文件密封或递交程序不合规可能影响有效性。需严格按照规定程序操作。' },
    { name: '评标委员会组织开标评标', risk: '评标专家与供应商存在利益关联可能影响公正性。需执行回避制度。' },
    { name: '发出中标通知书', risk: '未中标供应商可能对结果提出质疑。需保存完整评标过程记录。' },
    { name: '签订合同', risk: '合同金额超出预算需重新审批。签订合同前应确认资金到位情况。' },
    { name: '结束', risk: '' },
  ],

  // ===== 竞争性谈判 =====
  'competitive_negotiation': [
    { name: '开始', risk: '' },
    { name: '需求部门确认采购需求并制定技术参数', risk: '谈判项目需求变更频繁可能导致谈判范围不清。需提前锁定核心需求。' },
    { name: '采购部门编制竞争性谈判文件', risk: '谈判文件评分标准不明确可能导致评审争议。应设置量化的评审指标。' },
    { name: '邀请不少于3家供应商参加谈判', risk: '邀请供应商数量不足3家违反规定。需确保满足最低数量要求。' },
    { name: '谈判小组与供应商逐一进行谈判', risk: '谈判过程信息泄露可能导致不公平竞争。需确保各轮谈判内容保密。' },
    { name: '供应商最后报价并提交', risk: '最后报价时间过短可能影响供应商充分响应。应给予合理准备时间。' },
    { name: '谈判小组确定成交供应商并发出成交通知书', risk: '未按评审报告推荐顺序确定成交供应商可能引发投诉。需严格按程序执行。' },
    { name: '签订合同', risk: '合同价格与谈判结果不一致可能导致审计风险。合同须如实反映谈判成果。' },
    { name: '结束', risk: '' },
  ],

  // ===== 询价采购 =====
  'inquiry': [
    { name: '开始', risk: '' },
    { name: '需求部门确认采购需求并制定技术参数', risk: '询价项目规格标准不统一可能导致报价无法横向比较。需统一技术参数。' },
    { name: '采购部门编制询价文件并确定供应商名单', risk: '供应商资质审核不严可能导致不合格供应商参与报价。需做好前置审查。' },
    { name: '发出询价通知书至确定的3家以上供应商', risk: '询价文件发出后擅自修改内容可能影响报价公平性。修改需通知所有供应商。' },
    { name: '供应商一次报出不得更改的价格', risk: '供应商报价超出预算导致采购失败。建议提前进行市场价格调研。' },
    { name: '采购部门比较供应商报价并推荐成交候选人', risk: '仅比较价格忽略其他因素可能导致采购质量不达标。需综合考虑性价比。' },
    { name: '确定成交供应商并向其发出成交通知书', risk: '成交通知书发出后供应商拒绝签约。可考虑收取保证金降低风险。' },
    { name: '签订合同', risk: '合同条款未涵盖询价文件全部要求可能导致履约争议。应逐项核对确认。' },
    { name: '结束', risk: '' },
  ],

  // ===== 单一来源 =====
  'single_source': [
    { name: '开始', risk: '' },
    { name: '需求部门确认采购需求并制定技术参数', risk: '单一来源采购需求缺乏竞争性对比，可能价格偏高。需加强成本核算。' },
    { name: '法务部门进行唯一性论证并出具报告', risk: '唯一性论证不充分可能导致采购方式选择被质疑。论证报告需详实充分。' },
    { name: '财务部门预算审核及资金审批', risk: '预算金额与实际采购需求差距过大可能需要调整。应确保预算精准。' },
    { name: '采购部门编制单一来源采购文件', risk: '采购文件中未充分体现单一来源合理性可能影响审批。需完整论证说明。' },
    { name: '单一来源采购公示3个工作日', risk: '公示期间收到异议未妥善处理可能导致采购中止。需建立异议处理机制。' },
    { name: '与供应商协商谈判并签订合同', risk: '缺乏竞争导致议价能力弱。建议参考历史采购价格或第三方评估价格。' },
    { name: '结束', risk: '' },
  ],
};

async function seed() {
  const conn = await mysql.createConnection({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '1qaz2wsx',
    database: 'policy_guide'
  });

  try {
    const [allNodes] = await conn.execute(
      'SELECT id, name, category FROM process_nodes WHERE is_current=1'
    );

    let updated = 0;
    for (const [categoryKey, risks] of Object.entries(riskData)) {
      const categoryPattern = `method-${categoryKey}`;
      const categoryNodes = allNodes.filter(n => n.category === categoryPattern);

      for (const riskItem of risks) {
        if (!riskItem.risk) continue;

        for (const node of categoryNodes) {
          if (node.name === riskItem.name) {
            await conn.execute(
              'UPDATE process_nodes SET risk_description = ? WHERE id = ?',
              [riskItem.risk, node.id]
            );
            updated++;
            console.log(`✅ [${categoryKey}] ${node.name}: ${riskItem.risk.substring(0, 30)}...`);
          }
        }
      }
    }

    console.log(`\n共更新 ${updated} 个节点的风险提示`);
  } finally {
    await conn.end();
  }
}

seed().catch(console.error);
