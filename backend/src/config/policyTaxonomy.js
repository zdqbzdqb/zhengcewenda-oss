export const POLICY_DIMENSIONS = Object.freeze({
  PROCUREMENT_DOMAIN: 'procurement_domain',
  PROCUREMENT_METHOD: 'procurement_method',
  PROCUREMENT_SUBJECT: 'procurement_subject',
  DECISION: 'decision',
  THRESHOLD: 'threshold',
  SPECIAL_SCENARIO: 'special_scenario',
  CLAUSE_FUNCTION: 'clause_function'
});

export const POLICY_TAGS = Object.freeze([
  {
    tagId: 'domain-government-procurement',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_DOMAIN,
    label: '政府采购',
    aliases: ['政府采购', '财政性资金采购', '采购人采购'],
    keywords: ['政府采购', '财政性资金', '采购人', '集中采购目录', '政府采购活动']
  },
  {
    tagId: 'domain-centralized-procurement',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_DOMAIN,
    label: '集中采购',
    aliases: ['集中采购', '集中采购机构', '集采'],
    keywords: ['集中采购', '集中采购机构', '集中采购目录', '委托集中采购机构']
  },
  {
    tagId: 'domain-decentralized-procurement',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_DOMAIN,
    label: '分散采购',
    aliases: ['分散采购', '自行采购', '部门采购'],
    keywords: ['分散采购', '采购人自行采购', '自行组织采购', '部门集中采购']
  },
  {
    tagId: 'method-open-tender',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '公开招标',
    aliases: ['公开招标', '招标采购', '公开招标方式'],
    keywords: ['公开招标', '招标公告', '投标', '开标', '评标委员会', '中标']
  },
  {
    tagId: 'method-invited-tender',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '邀请招标',
    aliases: ['邀请招标', '邀请投标'],
    keywords: ['邀请招标', '投标邀请书', '邀请供应商', '有限范围供应商']
  },
  {
    tagId: 'method-competitive-negotiation',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '竞争性谈判',
    aliases: ['竞争性谈判', '谈判采购'],
    keywords: ['竞争性谈判', '谈判小组', '谈判文件', '最终报价', '重新招标未能成立']
  },
  {
    tagId: 'method-competitive-consultation',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '竞争性磋商',
    aliases: ['竞争性磋商', '磋商采购'],
    keywords: ['竞争性磋商', '磋商小组', '磋商文件', '综合评分', '服务项目']
  },
  {
    tagId: 'method-inquiry',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '询价',
    aliases: ['询价', '询价采购'],
    keywords: ['询价', '询价通知书', '报价', '货比三家', '规格标准统一']
  },
  {
    tagId: 'method-single-source',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '单一来源采购',
    aliases: ['单一来源', '单一来源采购'],
    keywords: ['单一来源', '唯一供应商', '只能从唯一供应商', '不可替代', '专有技术']
  },
  {
    tagId: 'method-framework-agreement',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '框架协议采购',
    aliases: ['框架协议', '框架协议采购'],
    keywords: ['框架协议', '封闭式框架协议', '开放式框架协议', '入围供应商', '二次竞价']
  },
  {
    tagId: 'method-agreement-supply',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '协议供货',
    aliases: ['协议供货', '定点供货'],
    keywords: ['协议供货', '定点供货', '协议供应商', '供货协议']
  },
  {
    tagId: 'method-electronic-marketplace',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_METHOD,
    label: '电子卖场',
    aliases: ['电子卖场', '网上商城', '电子商城'],
    keywords: ['电子卖场', '网上商城', '电子商城', '网上超市', '电子采购平台']
  },
  {
    tagId: 'subject-goods',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_SUBJECT,
    label: '货物',
    aliases: ['货物', '物资', '设备'],
    keywords: ['货物', '设备', '物资', '产品', '办公用品', '计算机', '服务器', '车辆']
  },
  {
    tagId: 'subject-computer',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_SUBJECT,
    label: '电脑及计算机设备',
    aliases: ['电脑', '计算机', '台式机', '笔记本', '服务器'],
    keywords: ['电脑', '计算机', '台式机', '笔记本', '服务器', '显示器', '工作站']
  },
  {
    tagId: 'subject-office-equipment',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_SUBJECT,
    label: '办公设备',
    aliases: ['办公设备', '打印机', '复印机', '扫描仪'],
    keywords: ['办公设备', '打印机', '复印机', '扫描仪', '传真机', '办公家具']
  },
  {
    tagId: 'subject-it-software',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_SUBJECT,
    label: '信息化及软件',
    aliases: ['信息化', '软件', '信息系统'],
    keywords: ['信息化', '软件', '信息系统', '数字化', '网络', '运维系统']
  },
  {
    tagId: 'subject-works',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_SUBJECT,
    label: '工程',
    aliases: ['工程', '建设工程', '施工'],
    keywords: ['工程', '建设工程', '施工', '装修', '修缮', '改造工程', '工程项目']
  },
  {
    tagId: 'subject-services',
    dimension: POLICY_DIMENSIONS.PROCUREMENT_SUBJECT,
    label: '服务',
    aliases: ['服务', '服务项目'],
    keywords: ['服务', '咨询', '运维', '物业', '监理', '审计', '评估', '培训', '软件开发']
  },
  {
    tagId: 'threshold-procurement-quota',
    dimension: POLICY_DIMENSIONS.THRESHOLD,
    label: '采购限额标准',
    aliases: ['采购限额', '限额标准'],
    keywords: ['采购限额标准', '限额标准', '采购限额', '分散采购限额', '达到采购限额']
  },
  {
    tagId: 'threshold-open-tender-quota',
    dimension: POLICY_DIMENSIONS.THRESHOLD,
    label: '公开招标数额标准',
    aliases: ['公开招标数额', '招标限额', '招标数额标准'],
    keywords: ['公开招标数额标准', '招标数额标准', '招标限额', '达到公开招标数额', '必须公开招标']
  },
  {
    tagId: 'threshold-budget-amount',
    dimension: POLICY_DIMENSIONS.THRESHOLD,
    label: '预算金额',
    aliases: ['预算', '预算金额', '采购预算'],
    keywords: ['预算金额', '采购预算', '项目预算', '预算价', '最高限价', '控制价', '万元']
  },
  {
    tagId: 'decision-procurement-method',
    dimension: POLICY_DIMENSIONS.DECISION,
    label: '采购方式选择',
    aliases: ['采购方式', '招标方式', '怎么采购', '怎么弄'],
    keywords: ['采购方式', '招标方式', '采用什么方式', '用什么方式', '怎么采购', '如何采购', '怎么弄']
  },
  {
    tagId: 'decision-centralized-catalog',
    dimension: POLICY_DIMENSIONS.DECISION,
    label: '集中采购目录判断',
    aliases: ['集中采购目录', '集采目录', '目录内'],
    keywords: ['集中采购目录', '集采目录', '目录内', '目录外', '框架协议', '协议供货', '电子卖场']
  },
  {
    tagId: 'decision-risk-compliance',
    dimension: POLICY_DIMENSIONS.DECISION,
    label: '风险合规判断',
    aliases: ['合规风险', '风险', '违规'],
    keywords: ['合规风险', '风险', '违规', '不得', '禁止', '审计', '投诉', '质疑']
  },
  {
    tagId: 'scenario-emergency',
    dimension: POLICY_DIMENSIONS.SPECIAL_SCENARIO,
    label: '紧急采购',
    aliases: ['紧急采购', '紧急情况'],
    keywords: ['紧急采购', '紧急情况', '不可预见', '抢险救灾', '突发事件', '不能满足紧急需要']
  },
  {
    tagId: 'scenario-failed-tender',
    dimension: POLICY_DIMENSIONS.SPECIAL_SCENARIO,
    label: '招标失败',
    aliases: ['招标失败', '废标', '流标'],
    keywords: ['招标失败', '废标', '流标', '重新招标', '没有供应商投标', '没有合格标的']
  },
  {
    tagId: 'scenario-imported-products',
    dimension: POLICY_DIMENSIONS.SPECIAL_SCENARIO,
    label: '进口产品',
    aliases: ['进口产品', '进口设备'],
    keywords: ['进口产品', '进口设备', '采购进口', '进口论证', '国内产品无法满足']
  },
  {
    tagId: 'scenario-confidential',
    dimension: POLICY_DIMENSIONS.SPECIAL_SCENARIO,
    label: '涉密采购',
    aliases: ['涉密', '保密', '秘密'],
    keywords: ['涉密', '保密', '秘密', '机密', '绝密', '涉密采购']
  },
  {
    tagId: 'scenario-sme-support',
    dimension: POLICY_DIMENSIONS.SPECIAL_SCENARIO,
    label: '中小企业扶持',
    aliases: ['中小企业', '小微企业', '预留份额'],
    keywords: ['中小企业', '小微企业', '预留采购份额', '价格扣除', '政府采购促进中小企业发展']
  },
  {
    tagId: 'scenario-domestic-preference',
    dimension: POLICY_DIMENSIONS.SPECIAL_SCENARIO,
    label: '支持国产',
    aliases: ['国产', '本国产品'],
    keywords: ['本国货物', '本国工程', '本国服务', '支持国产', '采购本国产品']
  },
  {
    tagId: 'function-scope',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '适用范围',
    aliases: ['适用范围', '范围'],
    keywords: ['适用范围', '适用于', '本办法适用', '本规定适用', '范围']
  },
  {
    tagId: 'function-definition',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '定义解释',
    aliases: ['定义', '解释'],
    keywords: ['是指', '所称', '定义', '解释', '含义']
  },
  {
    tagId: 'function-condition',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '适用条件',
    aliases: ['条件', '情形'],
    keywords: ['符合下列情形', '具备下列条件', '可以采用', '应当符合', '适用条件']
  },
  {
    tagId: 'function-procedure',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '程序要求',
    aliases: ['程序', '流程', '步骤'],
    keywords: ['程序', '流程', '步骤', '公告', '公示', '审批', '备案', '提交']
  },
  {
    tagId: 'function-material',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '材料要求',
    aliases: ['材料', '资料', '文件'],
    keywords: ['材料', '资料', '申请文件', '采购文件', '响应文件', '证明材料', '清单']
  },
  {
    tagId: 'function-obligation',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '义务要求',
    aliases: ['义务', '应当', '不得'],
    keywords: ['应当', '必须', '不得', '禁止', '采购人应当', '供应商应当']
  },
  {
    tagId: 'function-supervision-liability',
    dimension: POLICY_DIMENSIONS.CLAUSE_FUNCTION,
    label: '监督责任',
    aliases: ['监督', '责任', '处罚'],
    keywords: ['监督检查', '法律责任', '处罚', '责令改正', '投诉', '举报', '追究责任']
  }
]);

export const POLICY_TAG_BY_ID = Object.freeze(
  POLICY_TAGS.reduce((acc, tag) => {
    acc[tag.tagId] = tag;
    return acc;
  }, {})
);

export default Object.freeze({
  dimensions: POLICY_DIMENSIONS,
  tags: POLICY_TAGS,
  tagById: POLICY_TAG_BY_ID
});
