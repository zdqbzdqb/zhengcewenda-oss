import { maskNegatedSpecialFlagSegments } from './specialFlagUtils.js';

const EMPTY_RESULT = Object.freeze({
  applicable: false,
  confidence: 0,
  decisionType: 'none',
  conclusion: '',
  recommendedMethod: '',
  conditions: [],
  missingFields: [],
  searchAnchors: [],
  riskWarnings: [],
  ruleHits: []
});

const METHOD_RULES = [
  {
    id: 'method-single-source',
    label: '单一来源采购',
    pattern: /单一来源|唯一供应商|只能从唯一|不可替代|专利|专有技术/,
    method: '单一来源采购',
    conditions: [
      '只能从唯一供应商处采购，或发生不可预见紧急情况不能从其他供应商处采购',
      '采用单一来源采购前通常需要论证、审批和公示，具体以适用制度为准'
    ],
    anchors: ['单一来源采购 适用情形', '单一来源采购 公示 论证 审批', '政府采购法 单一来源采购']
  },
  {
    id: 'method-inquiry',
    label: '询价采购',
    pattern: /询价|报价|货比三家/,
    method: '询价采购',
    conditions: [
      '采购的货物规格、标准统一，现货货源充足且价格变化幅度较小',
      '应向符合资格条件的供应商发出询价通知，并按报价规则确定成交供应商'
    ],
    anchors: ['询价采购 适用条件', '政府采购 询价 通知书 成交原则', '货物 规格标准统一 现货货源充足']
  },
  {
    id: 'method-competitive-negotiation',
    label: '竞争性谈判',
    pattern: /竞争性谈判|谈判采购|竞争谈判/,
    method: '竞争性谈判',
    conditions: [
      '招标后没有供应商投标、没有合格标的，或重新招标未能成立',
      '技术复杂或性质特殊，不能确定详细规格或具体要求',
      '采用招标所需时间不能满足用户紧急需要，或不能事先计算出价格总额'
    ],
    anchors: ['竞争性谈判 适用情形', '政府采购 非招标采购方式 竞争性谈判', '招标失败 竞争性谈判']
  },
  {
    id: 'method-open-tender',
    label: '公开招标',
    pattern: /公开招标|招标数额|招标限额|必须招标/,
    method: '公开招标',
    conditions: [
      '达到公开招标数额标准的政府采购项目，通常应采用公开招标方式',
      '因特殊情况需要采用公开招标以外采购方式的，应按规定履行审批程序'
    ],
    anchors: ['公开招标 数额标准', '政府采购 公开招标 数额标准', '达到公开招标数额标准 采购方式']
  }
];

const INTENT_RULES = [
  {
    id: 'intent-process',
    decisionType: 'process_guidance',
    pattern: /流程|步骤|程序|怎么走|如何办理|怎么办理|操作/,
    anchors: ['采购流程', '政府采购 程序', '采购方式 操作流程']
  },
  {
    id: 'intent-materials',
    decisionType: 'materials_guidance',
    pattern: /材料|资料|文件|清单|提交|准备什么/,
    anchors: ['采购申请材料', '采购文件 编制 要求', '政府采购 资料清单']
  },
  {
    id: 'intent-legal-basis',
    decisionType: 'legal_basis',
    pattern: /依据|条款|规定|法规|法律|政策|文件依据/,
    anchors: ['政府采购法', '政府采购法实施条例', '政府采购 采购方式 法律依据']
  },
  {
    id: 'intent-risk',
    decisionType: 'risk_check',
    pattern: /风险|违规|合规|审计|能不能|是否可以|注意事项/,
    anchors: ['政府采购 合规风险', '采购方式 适用条件 风险', '规避公开招标 风险']
  }
];

const GOODS_PATTERN = /货物|设备|电脑|计算机|台式机|笔记本|办公设备|打印机|复印机|服务器|显示器/;
const COMPUTER_PATTERN = /电脑|计算机|台式机|笔记本|办公设备|打印机|复印机|一体机|显示器/;
const ENGINEERING_PATTERN = /工程|施工|修缮|装修|改造|整修|营房|建设工程/;
const AMOUNT_PATTERN = /(\d+(?:\.\d+)?)\s*(万元|万|元|千元|亿元|亿)/;

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function pushUnique(target, values) {
  for (const value of asArray(values)) {
    if (value && !target.includes(value)) {
      target.push(value);
    }
  }
}

function getSlot(slots, names) {
  for (const name of names) {
    if (slots && slots[name] !== undefined && slots[name] !== null && slots[name] !== '') {
      return slots[name];
    }
  }
  return undefined;
}

function parseAmount(question, slots) {
  const slotAmount = getSlot(slots, [
    'amount',
    'budget',
    'budgetAmount',
    'purchaseAmount',
    'estimatedAmount',
    'projectAmount'
  ]);

  if (typeof slotAmount === 'number' && Number.isFinite(slotAmount)) {
    return slotAmount;
  }

  if (slotAmount && typeof slotAmount === 'object' && Number.isFinite(slotAmount.valueYuan)) {
    return slotAmount.valueYuan;
  }

  if (typeof slotAmount === 'string') {
    const parsed = parseAmountText(slotAmount);
    if (parsed !== null) return parsed;
  }

  return parseAmountText(question);
}

function parseAmountText(text) {
  const match = normalizeText(text).match(AMOUNT_PATTERN);
  if (!match) return null;

  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;

  const unit = match[2];
  if (unit === '亿元' || unit === '亿') return value * 100000000;
  if (unit === '万元' || unit === '万') return value * 10000;
  if (unit === '千元') return value * 1000;
  return value;
}

function formatAmount(amount) {
  if (!Number.isFinite(amount)) return '';
  if (amount >= 10000 && amount % 10000 === 0) return `${amount / 10000}万元`;
  if (amount >= 10000) return `${(amount / 10000).toFixed(2)}万元`;
  return `${amount}元`;
}

function parseThreshold(slots) {
  const threshold = getSlot(slots, [
    'publicTenderThreshold',
    'openTenderThreshold',
    'localOpenTenderThreshold',
    '公开招标数额标准'
  ]);

  if (typeof threshold === 'number' && Number.isFinite(threshold)) {
    return threshold;
  }

  if (typeof threshold === 'string') {
    return parseAmountText(threshold);
  }

  return null;
}

function getProcurementObject(slots) {
  return slots?.procurementObject && typeof slots.procurementObject === 'object'
    ? slots.procurementObject
    : {};
}

function hasCatalogInfo(question, slots) {
  const value = getSlot(slots, [
    'catalogStatus',
    'isCentralizedCatalog',
    'centralizedCatalog',
    'inCentralizedCatalog',
    'catalogMatched',
    '集中采购目录'
  ]);
  return value !== undefined ||
    /集中采购目录|集采目录|采购目录|目录内|目录外|未列入目录|未纳入|没有纳入|不在目录|非目录|不是集中采购目录|框架协议|协议供货|电子卖场/.test(String(question || ''));
}

function inferRecommendedMethod(amount, threshold, catalogKnown, isComputerOrOffice) {
  if (threshold !== null && amount !== null && amount >= threshold) {
    return '公开招标';
  }

  if (isComputerOrOffice && catalogKnown) {
    return '优先核验集中采购、框架协议或协议供货';
  }

  if (amount !== null) {
    return '按集中采购目录和当地公开招标数额标准确定';
  }

  return '';
}

function buildConclusion({ hasGoods, hasEngineering, amount, threshold, catalogKnown, isComputerOrOffice, procurementObject, methodHits }) {
  if (procurementObject?.objectType === 'ambiguous_green_project') {
    return `该问题已识别为${procurementObject.objectName}，预算约${formatAmount(amount)}。需先确认是绿化养护服务还是绿化施工/改造工程，再分别适用服务采购或工程采购路径。`;
  }

  if (hasEngineering && amount !== null) {
    return `该问题已识别为${procurementObject?.objectName || '工程/修缮类项目'}，预算约${formatAmount(amount)}。工程类项目不能直接套用电脑等货物采购规则，应先确认是否属于政府采购工程、是否适用招标投标法体系及本级采购限额/公开招标标准。`;
  }

  if (hasGoods && amount !== null) {
    if (threshold !== null && amount >= threshold) {
      return `该货物采购预算约${formatAmount(amount)}，已达到当前提供的公开招标数额标准，应优先按公开招标判断；仍需同步确认是否属于集中采购目录。`;
    }

    if (threshold !== null) {
      return `该货物采购预算约${formatAmount(amount)}，未达到当前提供的公开招标数额标准，但仍需确认集中采购目录、分散采购限额和本地采购规则后确定方式。`;
    }

    return `该问题已识别为货物采购且包含金额${formatAmount(amount)}，采购方式需要先确认集中采购目录和当地公开招标数额标准。`;
  }

  if (isComputerOrOffice) {
    return '电脑或办公设备通常需要优先核验集中采购目录、框架协议或协议供货规则，再判断是否进入公开招标或其他采购方式。';
  }

  if (methodHits.length > 0) {
    const names = methodHits.map(hit => hit.label).join('、');
    return `问题涉及${names}，已给出相应适用条件和检索锚点，需结合项目事实核验是否满足法定适用情形。`;
  }

  return '未命中明确采购方式判断规则，可结合检索锚点补充查询。';
}

export function evaluatePolicyRules(question = '', slots = {}) {
  const text = normalizeText(question);
  const ruleText = maskNegatedSpecialFlagSegments(text);
  const result = {
    ...EMPTY_RESULT,
    conditions: [],
    missingFields: [],
    searchAnchors: [],
    riskWarnings: [],
    ruleHits: []
  };

  const amount = parseAmount(text, slots);
  const threshold = parseThreshold(slots);
  const procurementObject = getProcurementObject(slots);
  const isAmbiguousGreenProject = procurementObject.objectType === 'ambiguous_green_project';
  const hasEngineering = procurementObject.primaryCategory === 'engineering' || ENGINEERING_PATTERN.test(text);
  const hasGoods = !hasEngineering && (
    procurementObject.primaryCategory === 'goods' ||
    GOODS_PATTERN.test(text) ||
    Boolean(getSlot(slots, ['itemType', 'purchaseType', '品目']))
  );
  const isComputerOrOffice = !hasEngineering && (
    procurementObject.objectType === 'computer_equipment' ||
    procurementObject.objectType === 'office_equipment' ||
    procurementObject.procurementNature?.includes?.('office_equipment') ||
    COMPUTER_PATTERN.test(text) ||
    /电脑|计算机|办公设备/.test(String(getSlot(slots, ['itemName', '品目']) || ''))
  );
  const catalogKnown = hasCatalogInfo(text, slots);
  const methodHits = [];
  const decisionTypes = new Set();

  if (hasGoods && amount !== null) {
    result.applicable = true;
    result.confidence = Math.max(result.confidence, 0.78);
    result.decisionType = 'procurement_method';
    result.ruleHits.push('goods-amount-procurement-method');
    pushUnique(result.conditions, [
      '先确认采购标的是否属于货物类，以及是否属于集中采购目录',
      '再核对采购预算金额是否达到当地公开招标数额标准',
      '如达到公开招标数额标准，原则上应采用公开招标；改用其他方式需核验审批条件'
    ]);
    pushUnique(result.searchAnchors, [
      '集中采购目录',
      '当地公开招标数额标准',
      '政府采购 货物 采购方式',
      '分散采购限额标准'
    ]);
    if (!catalogKnown) pushUnique(result.missingFields, '是否属于集中采购目录');
    if (threshold === null) pushUnique(result.missingFields, '当地公开招标数额标准');
    pushUnique(result.riskWarnings, '仅凭金额不能最终确定采购方式，需同时核验集中采购目录、采购限额标准和地方规定。');
  }

  if (isAmbiguousGreenProject && amount !== null) {
    result.applicable = true;
    result.confidence = Math.max(result.confidence, 0.72);
    result.decisionType = 'ambiguous_procurement_object';
    result.ruleHits.push('ambiguous-green-service-or-engineering');
    pushUnique(result.conditions, [
      '营区/园区绿化需先区分绿化养护服务、绿化施工工程或含货物的综合项目',
      '如属于绿化养护、保洁等持续性事项，通常按服务采购路径核验',
      '如包含施工、改造、种植工程量或工程建设内容，应按工程/修缮项目路径核验'
    ]);
    pushUnique(result.searchAnchors, [
      '绿化养护 服务采购',
      '绿化工程 采购方式',
      '工程 服务 采购方式 区分',
      '政府采购 服务 采购方式',
      '政府采购 工程 采购方式'
    ]);
    pushUnique(result.missingFields, [
      '绿化事项属于养护服务还是施工工程',
      '适用地区和单位层级',
      '当地采购限额标准'
    ]);
    pushUnique(result.riskWarnings, '绿化事项性质不明时不能直接套用货物采购、服务采购或工程采购单一路径，应先确认项目内容。');
  }

  if (hasEngineering && amount !== null) {
    result.applicable = true;
    result.confidence = Math.max(result.confidence, 0.8);
    result.decisionType = 'engineering_procurement_method';
    result.ruleHits.push('engineering-amount-procurement-method');
    pushUnique(result.conditions, [
      '先确认项目是否属于工程建设、修缮装修或整修项目',
      '工程类项目应区分政府采购法体系与招标投标法体系的适用边界',
      '再核对本地区工程类采购限额标准、公开招标数额标准或必须招标标准'
    ]);
    pushUnique(result.searchAnchors, [
      '政府采购 工程 采购方式',
      '工程 修缮 装修 采购方式',
      '工程项目 公开招标 数额标准',
      '政府采购工程 招标投标法',
      '工程采购限额标准'
    ]);
    pushUnique(result.missingFields, [
      '工程项目属性和适用法律体系',
      '当地工程类公开招标或必须招标标准'
    ]);
    pushUnique(result.riskWarnings, '工程、修缮、装修项目不能简单套用货物采购或办公设备采购规则，应先确认工程属性和适用标准。');
  }

  if (isComputerOrOffice) {
    result.applicable = true;
    result.confidence = Math.max(result.confidence, amount !== null ? 0.82 : 0.68);
    if (result.decisionType === 'none') result.decisionType = 'catalog_or_framework_check';
    result.ruleHits.push('computer-office-equipment-catalog-check');
    pushUnique(result.conditions, [
      '电脑、计算机及常见办公设备应优先查询集中采购目录',
      '如纳入框架协议、协议供货或电子卖场范围，应按对应规则执行',
      '目录或框架规则不排除金额达到标准时的公开招标判断'
    ]);
    pushUnique(result.searchAnchors, [
      '计算机 集中采购目录',
      '办公设备 集中采购目录',
      '框架协议采购',
      '协议供货',
      '电子卖场 政府采购'
    ]);
    if (!catalogKnown) pushUnique(result.missingFields, '电脑/办公设备是否纳入集中采购目录或框架协议');
  }

  for (const rule of METHOD_RULES) {
    if (!rule.pattern.test(ruleText)) continue;

    result.applicable = true;
    result.confidence = Math.max(result.confidence, 0.7);
    methodHits.push(rule);
    result.ruleHits.push(rule.id);
    pushUnique(result.conditions, rule.conditions);
    pushUnique(result.searchAnchors, rule.anchors);
    if (!result.recommendedMethod) result.recommendedMethod = rule.method;
    if (result.decisionType === 'none') result.decisionType = 'method_condition_lookup';
  }

  for (const rule of INTENT_RULES) {
    if (!rule.pattern.test(text)) continue;

    result.applicable = true;
    result.confidence = Math.max(result.confidence, 0.58);
    decisionTypes.add(rule.decisionType);
    result.ruleHits.push(rule.id);
    pushUnique(result.searchAnchors, rule.anchors);
  }

  if (decisionTypes.size > 0 && result.decisionType === 'none') {
    result.decisionType = [...decisionTypes][0];
  } else if (decisionTypes.size > 0 && result.decisionType !== 'procurement_method') {
    result.decisionType = `${result.decisionType}+${[...decisionTypes].join('+')}`;
  }

  if (!result.recommendedMethod) {
    result.recommendedMethod = inferRecommendedMethod(amount, threshold, catalogKnown, isComputerOrOffice);
  }

  if (methodHits.some(rule => rule.id === 'method-single-source')) {
    pushUnique(result.riskWarnings, '单一来源采购适用条件较严，需保留唯一性论证、审批和公示材料，避免以便利性替代法定理由。');
  }

  if (methodHits.some(rule => rule.id === 'method-open-tender') && threshold === null) {
    pushUnique(result.missingFields, '当地或本级预算单位适用的公开招标数额标准');
  }

  result.conclusion = buildConclusion({
    hasGoods,
    hasEngineering,
    amount,
    threshold,
    catalogKnown,
    isComputerOrOffice,
    procurementObject,
    methodHits
  });

  if (!result.applicable) {
    result.conclusion = '暂未命中 Phase 1 规则。';
  }

  result.ruleHits = [...new Set(result.ruleHits)];
  result.confidence = Number(result.confidence.toFixed(2));
  return result;
}

export default {
  evaluatePolicyRules
};
