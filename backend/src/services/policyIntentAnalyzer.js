import { maskNegatedSpecialFlagSegments } from './specialFlagUtils.js';

const INTENTS = Object.freeze({
  PROCUREMENT_METHOD: 'procurement_method',
  CATALOG_CHECK: 'catalog_check',
  PROCESS_GUIDANCE: 'process_guidance',
  MATERIALS_GUIDANCE: 'materials_guidance',
  LEGAL_BASIS: 'legal_basis',
  RISK_CHECK: 'risk_check',
  GENERAL: 'general'
});

const TAGS = Object.freeze({
  GOVERNMENT_PROCUREMENT: 'government_procurement',
  GOODS: 'goods',
  SERVICES: 'services',
  ENGINEERING: 'engineering',
  IT: 'it',
  COMPUTER: 'computer',
  OFFICE_EQUIPMENT: 'office_equipment',
  PROCUREMENT_METHOD: 'procurement_method',
  CENTRALIZED_CATALOG: 'centralized_procurement_catalog',
  OPEN_TENDER_THRESHOLD: 'open_tender_threshold',
  OPEN_TENDER: 'open_tender',
  DISTRIBUTED_PROCUREMENT_LIMIT: 'distributed_procurement_limit',
  FRAMEWORK_AGREEMENT: 'framework_agreement',
  AGREEMENT_SUPPLY: 'agreement_supply',
  ELECTRONIC_MARKETPLACE: 'electronic_marketplace',
  SINGLE_SOURCE: 'single_source',
  INQUIRY: 'inquiry',
  COMPETITIVE_NEGOTIATION: 'competitive_negotiation',
  IMPORTED: 'imported',
  CONFIDENTIAL: 'confidential',
  URGENT: 'urgent'
});

const INTENT_ALIASES = Object.freeze({
  choose_procurement_method: INTENTS.PROCUREMENT_METHOD,
  procurement_method: INTENTS.PROCUREMENT_METHOD,
  catalog_or_framework_check: INTENTS.CATALOG_CHECK,
  explain_process: INTENTS.PROCESS_GUIDANCE,
  process_guidance: INTENTS.PROCESS_GUIDANCE,
  required_documents: INTENTS.MATERIALS_GUIDANCE,
  materials_guidance: INTENTS.MATERIALS_GUIDANCE,
  legal_basis: INTENTS.LEGAL_BASIS,
  risk_check: INTENTS.RISK_CHECK,
  general: INTENTS.GENERAL
});

const CATEGORY_TAGS = Object.freeze({
  goods: TAGS.GOODS,
  service: TAGS.SERVICES,
  services: TAGS.SERVICES,
  engineering: TAGS.ENGINEERING,
  it: TAGS.IT
});

const FLAG_TAGS = Object.freeze({
  computer: TAGS.COMPUTER,
  officeEquipment: TAGS.OFFICE_EQUIPMENT,
  singleSource: TAGS.SINGLE_SOURCE,
  imported: TAGS.IMPORTED,
  confidential: TAGS.CONFIDENTIAL,
  urgent: TAGS.URGENT
});

const QUERY_BY_TAG = Object.freeze({
  [TAGS.GOVERNMENT_PROCUREMENT]: ['政府采购'],
  [TAGS.GOODS]: ['政府采购 货物 采购方式', '货物采购'],
  [TAGS.SERVICES]: ['政府采购 服务 采购方式'],
  [TAGS.ENGINEERING]: ['政府采购 工程 采购方式'],
  [TAGS.IT]: ['信息化项目 政府采购'],
  [TAGS.COMPUTER]: ['计算机 集中采购目录', '电脑 政府采购'],
  [TAGS.OFFICE_EQUIPMENT]: ['办公设备 集中采购目录'],
  [TAGS.PROCUREMENT_METHOD]: ['政府采购 采购方式'],
  [TAGS.CENTRALIZED_CATALOG]: ['集中采购目录', '政府采购 集中采购目录'],
  [TAGS.OPEN_TENDER_THRESHOLD]: ['公开招标数额标准', '政府采购 公开招标 数额标准'],
  [TAGS.OPEN_TENDER]: ['公开招标 适用条件', '达到公开招标数额标准 采购方式'],
  [TAGS.DISTRIBUTED_PROCUREMENT_LIMIT]: ['分散采购限额标准'],
  [TAGS.FRAMEWORK_AGREEMENT]: ['框架协议采购'],
  [TAGS.AGREEMENT_SUPPLY]: ['协议供货'],
  [TAGS.ELECTRONIC_MARKETPLACE]: ['电子卖场 政府采购'],
  [TAGS.SINGLE_SOURCE]: ['单一来源采购 适用情形'],
  [TAGS.INQUIRY]: ['询价采购 适用条件'],
  [TAGS.COMPETITIVE_NEGOTIATION]: ['竞争性谈判 适用情形'],
  [TAGS.IMPORTED]: ['政府采购 进口产品'],
  [TAGS.CONFIDENTIAL]: ['涉密 政府采购'],
  [TAGS.URGENT]: ['紧急采购 政府采购']
});

const REQUIRED_FOR_METHOD = Object.freeze(['catalogStatus', 'openTenderThreshold']);

const INTERNAL_POLICY_PATTERN = /\u4ef7\u683c\u865a\u9ad8|\u8ffd\u7f34|\u4f9d\u89c4|\u8c03\u67e5\u6838\u5b9e|\u5904\u7406\u6743\u9650|\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8|\u8fdd\u89c4\u5904\u7406|\u4ece\u8f7b\u5904\u7406|\u52a0\u91cd\u5904\u7406|\u62d2\u4e0d\u7f34\u4ed8|\u91cd\u5927\u635f\u5931|\u6027\u8d28\u6076\u52a3|\u95ee\u9898\u5904\u7406/;

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function add(target, values) {
  for (const value of asArray(values)) {
    if (value && !target.includes(value)) target.push(value);
  }
}

function getSlot(slots, names) {
  for (const name of names) {
    const value = slots?.[name];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function getProcurementObject(slots) {
  return slots?.procurementObject && typeof slots.procurementObject === 'object'
    ? slots.procurementObject
    : {};
}

function hasAny(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

function hasCatalogInfo(question, slots) {
  return (
    getSlot(slots, [
      'catalogStatus',
      'isCentralizedCatalog',
      'centralizedCatalog',
      'inCentralizedCatalog',
      'catalogMatched',
      '集中采购目录'
    ]) !== undefined ||
    /集中采购目录|集采目录|目录内|目录外|未列入目录|不在目录|在目录|非目录|框架协议|协议供货|电子卖场/.test(question)
  );
}

function hasOpenTenderThreshold(slots) {
  return getSlot(slots, [
    'publicTenderThreshold',
    'openTenderThreshold',
    'localOpenTenderThreshold',
    '公开招标数额标准'
  ]) !== undefined;
}

function inferIntent(question, slots, ruleResult) {
  const routedIntent = {
    method_decision: INTENTS.PROCUREMENT_METHOD,
    process_guidance: INTENTS.PROCESS_GUIDANCE,
    policy_lookup: INTENTS.LEGAL_BASIS,
    special_scenario: INTENTS.RISK_CHECK,
    risk_check: INTENTS.RISK_CHECK,
    materials: INTENTS.MATERIALS_GUIDANCE
  }[slots?.questionRoute?.route];

  const candidates = [
    routedIntent,
    INTENT_ALIASES[ruleResult?.decisionType],
    INTENT_ALIASES[slots?.intent]
  ].filter(Boolean);

  if (ruleResult?.decisionType?.includes?.('procurement_method')) candidates.unshift(INTENTS.PROCUREMENT_METHOD);
  if (/采购方式|招标方式|怎么采购|如何采购|怎么弄|怎么做|走什么|采用什么方式|用什么方式/.test(question)) {
    candidates.unshift(INTENTS.PROCUREMENT_METHOD);
  }
  if (/集中采购目录|集采目录|框架协议|协议供货|电子卖场/.test(question)) candidates.unshift(INTENTS.CATALOG_CHECK);
  if (/流程|步骤|程序|怎么办理|办理/.test(question)) candidates.unshift(INTENTS.PROCESS_GUIDANCE);
  if (/材料|资料|文件|清单|准备哪些/.test(question)) candidates.unshift(INTENTS.MATERIALS_GUIDANCE);
  if (/依据|条款|规定|法规|政策|法律/.test(question)) candidates.unshift(INTENTS.LEGAL_BASIS);
  if (/风险|违规|合规|审计|能不能|是否可以|投诉|质疑|异议|举报|反馈/.test(question)) candidates.unshift(INTENTS.RISK_CHECK);

  if (INTERNAL_POLICY_PATTERN.test(question)) candidates.unshift(INTENTS.RISK_CHECK);

  return candidates[0] || INTENTS.GENERAL;
}

function inferTags(question, slots, ruleResult, intent) {
  const tags = [TAGS.GOVERNMENT_PROCUREMENT];
  const procurementObject = getProcurementObject(slots);

  if (intent === INTENTS.PROCUREMENT_METHOD || intent === INTENTS.CATALOG_CHECK) {
    add(tags, [TAGS.PROCUREMENT_METHOD, TAGS.CENTRALIZED_CATALOG, TAGS.OPEN_TENDER_THRESHOLD]);
  }

  const categoryTag = CATEGORY_TAGS[procurementObject.primaryCategory] || CATEGORY_TAGS[slots?.category] || CATEGORY_TAGS[getSlot(slots, ['itemType', 'purchaseType'])];
  if (categoryTag) add(tags, categoryTag);

  if (procurementObject.procurementNature?.includes?.('possible_service')) add(tags, TAGS.SERVICES);
  if (procurementObject.procurementNature?.includes?.('possible_engineering')) add(tags, TAGS.ENGINEERING);
  if (procurementObject.primaryCategory === 'goods' || hasAny(question, [/货物|设备|电脑|计算机|台式机|笔记本|服务器|打印机|复印机|办公设备/])) add(tags, TAGS.GOODS);
  if (hasAny(question, [/服务|咨询|运维|维护|审计|评估/])) add(tags, TAGS.SERVICES);
  if (procurementObject.primaryCategory === 'engineering' || hasAny(question, [/工程|施工|装修|修缮|改造|整修|营房/])) add(tags, TAGS.ENGINEERING);
  if (hasAny(question, [/软件|系统|信息化|信息系统|数字化|网络/])) add(tags, TAGS.IT);

  const itemName = normalizeText(getSlot(slots, ['itemName', '品目']));
  if (procurementObject.objectType === 'computer_equipment' || /电脑|计算机|台式机|笔记本|服务器|显示器/.test(`${question} ${itemName}`) || slots?.flags?.computer) {
    add(tags, [TAGS.COMPUTER, TAGS.OFFICE_EQUIPMENT, TAGS.CENTRALIZED_CATALOG, TAGS.FRAMEWORK_AGREEMENT, TAGS.AGREEMENT_SUPPLY, TAGS.ELECTRONIC_MARKETPLACE]);
  }

  if (procurementObject.objectType === 'office_equipment' || procurementObject.procurementNature?.includes?.('office_equipment')) {
    add(tags, [TAGS.OFFICE_EQUIPMENT, TAGS.CENTRALIZED_CATALOG, TAGS.FRAMEWORK_AGREEMENT, TAGS.AGREEMENT_SUPPLY, TAGS.ELECTRONIC_MARKETPLACE]);
  }

  for (const [flag, tag] of Object.entries(FLAG_TAGS)) {
    if (slots?.flags?.[flag]) add(tags, tag);
  }

  if (/公开招标|招标数额|招标限额|必须招标/.test(question) || /公开招标/.test(ruleResult?.recommendedMethod || '')) {
    add(tags, [TAGS.OPEN_TENDER, TAGS.OPEN_TENDER_THRESHOLD]);
  }
  if (/单一来源|唯一供应商|不可替代|专利/.test(question)) add(tags, TAGS.SINGLE_SOURCE);
  if (/询价|报价|货比三家/.test(question)) add(tags, TAGS.INQUIRY);
  if (/竞争性谈判|谈判采购|招标失败/.test(question)) add(tags, TAGS.COMPETITIVE_NEGOTIATION);

  for (const anchor of asArray(ruleResult?.searchAnchors)) {
    if (/集中采购目录|集采目录/.test(anchor)) add(tags, TAGS.CENTRALIZED_CATALOG);
    if (/公开招标|数额标准|招标限额/.test(anchor)) add(tags, [TAGS.OPEN_TENDER, TAGS.OPEN_TENDER_THRESHOLD]);
    if (/分散采购/.test(anchor)) add(tags, TAGS.DISTRIBUTED_PROCUREMENT_LIMIT);
    if (/框架协议/.test(anchor)) add(tags, TAGS.FRAMEWORK_AGREEMENT);
    if (/协议供货/.test(anchor)) add(tags, TAGS.AGREEMENT_SUPPLY);
    if (/电子卖场/.test(anchor)) add(tags, TAGS.ELECTRONIC_MARKETPLACE);
  }

  return unique(tags);
}

function inferMissingFields(question, slots, ruleResult, intent) {
  const missing = [];

  if (intent === INTENTS.PROCUREMENT_METHOD || intent === INTENTS.CATALOG_CHECK) {
    add(missing, slots?.missingFields);
    add(missing, ruleResult?.missingFields);
    if (!hasCatalogInfo(question, slots)) add(missing, 'catalogStatus');
    if (!hasOpenTenderThreshold(slots)) add(missing, 'openTenderThreshold');
  } else if (ruleResult?.decisionType === 'ambiguous_procurement_object') {
    add(missing, ruleResult?.missingFields);
  }

  return unique(missing);
}

function buildSearchQueries(question, tags, ruleResult, missingFields, slots = {}) {
  const queries = [];
  add(queries, ruleResult?.searchAnchors);

  for (const tag of tags) {
    add(queries, QUERY_BY_TAG[tag]);
  }

  if (INTERNAL_POLICY_PATTERN.test(question)) {
    add(queries, [
      '\u4ef7\u683c\u865a\u9ad8 \u95ee\u9898\u5904\u7406',
      '\u8ffd\u7f34\u6b3e\u9879 \u4f9d\u89c4\u8ffd\u7f34',
      '\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8 \u8c03\u67e5\u6838\u5b9e \u4f9d\u89c4\u5904\u7406',
      '\u8fdd\u89c4\u5904\u7406 \u4ece\u8f7b\u5904\u7406 \u52a0\u91cd\u5904\u7406',
      '\u62d2\u4e0d\u7f34\u4ed8 \u91cd\u5927\u635f\u5931 \u6027\u8d28\u6076\u52a3'
    ]);
  }

  if (tags.includes(TAGS.COMPUTER)) {
    add(queries, [
      '计算机 集中采购目录 公开招标数额标准',
      '电脑采购 集中采购目录 采购方式',
      '电脑采购 公开招标数额标准'
    ]);
  }

  if (tags.includes(TAGS.ENGINEERING)) {
    add(queries, [
      '政府采购 工程 采购方式',
      '工程 修缮 装修 采购方式',
      '政府采购工程 招标投标法',
      '工程项目 公开招标 数额标准'
    ]);
  }

  if (/绿化/.test(question)) {
    add(queries, [
      '绿化养护 服务采购',
      '绿化工程 采购方式',
      '园林绿化 政府采购',
      '工程 服务 采购方式 区分'
    ]);
  }

  if (/评审|评标|专家|评标委员会|评审专家/.test(question)) {
    add(queries, [
      '评标委员会成员 健康 特殊原因 补足 继续评标',
      '无法及时补足 停止评标 封存 投标文件 重新组建评标委员会',
      '评标中 评标委员会成员 缺席 回避 健康',
      '评标委员会 采购人代表 评审专家 成员人数 三分之二',
      '省级以上财政部门 政府采购评审专家库 随机方式抽取评审专家',
      '评标专家 正常履行职责 身体条件 独立评审',
      '采购人 采购代理机构 组织评标 维护评标秩序 独立评审',
      '评审专家 独立评审 客观公正 履职'
    ]);
  }

  if (/(中标|成交|公示|公告|异议|质疑|投诉|举报|反馈)/.test(question)) {
    add(queries, [
      '中标结果公告 中标公告期限 质疑 投诉',
      '成交结果公告 质疑 投诉',
      '中标 成交 结果 使权益受到损害 七个工作日 质疑',
      '采购人 采购代理机构 质疑函 接收方式 联系部门 电话 地址',
      '中标通知书发出后 不得违法改变中标结果',
      '单一来源采购方式公示 异议 公示期 书面意见',
      '单一来源公示异议 补充论证 五个工作日'
    ]);
  }

  if (missingFields.includes('catalogStatus')) add(queries, '采购品目 是否属于集中采购目录');
  if (missingFields.includes('openTenderThreshold')) add(queries, '当地 公开招标数额标准');

  const amountMatch = question.match(/\d+(?:\.\d+)?\s*(?:万|万元|百万|元)?/);
  if (amountMatch && tags.includes(TAGS.GOODS)) {
    add(queries, `${amountMatch[0]} 货物采购 公开招标数额标准`);
  }

  return unique(queries);
}

export function analyzePolicyIntent(question = '', slots = {}, ruleResult = {}) {
  const text = normalizeText(question);
  const intentText = maskNegatedSpecialFlagSegments(text);
  const intent = inferIntent(text, slots, ruleResult);
  const tags = inferTags(intentText, slots, ruleResult, intent);
  const missingFields = inferMissingFields(text, slots, ruleResult, intent);
  const searchQueries = buildSearchQueries(intentText, tags, ruleResult, missingFields, slots);

  return {
    intent,
    tags,
    missingFields,
    searchQueries,
    confidence: Number(Math.max(slots?.confidence || 0, ruleResult?.confidence || 0, intent === INTENTS.GENERAL ? 0.35 : 0.72).toFixed(2)),
    trace: {
      sourceIntent: slots?.intent || null,
      decisionType: ruleResult?.decisionType || null,
      ruleHits: asArray(ruleResult?.ruleHits)
    }
  };
}

export { INTENTS, TAGS, REQUIRED_FOR_METHOD };

export default {
  analyzePolicyIntent,
  INTENTS,
  TAGS
};
