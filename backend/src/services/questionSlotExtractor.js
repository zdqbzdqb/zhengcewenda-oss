import { hasAffirmedSpecialFlag } from './specialFlagUtils.js';

const INTENTS = Object.freeze({
  CHOOSE_PROCUREMENT_METHOD: 'choose_procurement_method',
  EXPLAIN_PROCESS: 'explain_process',
  REQUIRED_DOCUMENTS: 'required_documents',
  LEGAL_BASIS: 'legal_basis',
  RISK_CHECK: 'risk_check',
  GENERAL: 'general'
});

const FLAG_KEYS = Object.freeze([
  'computer',
  'officeEquipment',
  'urgent',
  'singleSource',
  'imported',
  'confidential'
]);

const CATEGORY_PATTERNS = [
  { value: 'it', patterns: [/软件/, /系统/, /平台/, /信息化/, /信息系统/, /数字化/, /网络/, /服务器/, /数据中心/] },
  { value: 'engineering', patterns: [/工程/, /施工/, /新建/, /修缮/, /装修/, /改造项目/, /整修/, /营房/, /维修改造/] },
  { value: 'goods', patterns: [/电脑/, /打印机/, /办公设备/, /家具/, /车辆/, /设备/, /耗材/, /货物/] },
  { value: 'service', patterns: [/服务(?!器)/, /物业/, /绿化养护/, /咨询/, /运维/, /维护/, /审计/, /评估/, /培训/, /餐饮/, /安保/] }
];

const PROCUREMENT_OBJECT_PATTERNS = [
  {
    objectType: 'ambiguous_green_project',
    objectName: '营区/园区绿化（可能是绿化养护服务或绿化工程）',
    primaryCategory: 'ambiguous',
    procurementNature: ['green_project_ambiguous', 'possible_service', 'possible_engineering'],
    patterns: [/营区绿化/, /院区绿化/, /园区绿化/, /场区绿化/, /绿化项目/],
    excludePatterns: [/绿化养护/, /绿化维护/, /绿化保养/, /绿化工程/, /绿化施工/, /绿化改造/, /绿化建设/],
    priority: 40,
    confidence: 0.82
  },
  {
    objectType: 'computer_equipment',
    objectName: '电脑/计算机设备',
    primaryCategory: 'goods',
    procurementNature: ['common_office_goods', 'office_equipment'],
    patterns: [/电脑/, /台式机/, /笔记本/, /计算机(?!系统)/, /一体机/, /显示器/],
    priority: 30
  },
  {
    objectType: 'office_equipment',
    objectName: '办公设备',
    primaryCategory: 'goods',
    procurementNature: ['common_office_goods', 'office_equipment'],
    patterns: [/办公设备/, /打印机/, /复印机/, /扫描仪/, /传真机/, /碎纸机/, /投影仪/],
    priority: 30
  },
  {
    objectType: 'office_furniture',
    objectName: '办公家具',
    primaryCategory: 'goods',
    procurementNature: ['common_office_goods', 'office_furniture'],
    patterns: [/办公家具/, /桌椅/, /办公桌/, /办公椅/, /文件柜/, /会议桌/, /沙发/, /书柜/],
    priority: 30
  },
  {
    objectType: 'vehicle',
    objectName: '车辆',
    primaryCategory: 'goods',
    procurementNature: ['goods_project', 'vehicle_purchase'],
    patterns: [/车辆/, /公务用车/, /汽车/, /客车/, /货车/, /专用车/, /执法执勤车/, /救护车/, /消防车/],
    priority: 30
  },
  {
    objectType: 'general_equipment',
    objectName: '通用设备',
    primaryCategory: 'goods',
    procurementNature: ['goods_project', 'general_equipment'],
    patterns: [/通用设备/, /空调/, /电梯/, /锅炉/, /发电机/, /照明设备/, /音视频设备/, /会议设备/],
    priority: 22
  },
  {
    objectType: 'special_equipment',
    objectName: '专用设备',
    primaryCategory: 'goods',
    procurementNature: ['goods_project', 'special_equipment'],
    patterns: [/专用设备/, /医疗设备/, /实验设备/, /检测设备/, /检验设备/, /训练器材/, /教学设备/, /安防设备/, /消防设备/],
    priority: 24
  },
  {
    objectType: 'consumables',
    objectName: '耗材/办公用品',
    primaryCategory: 'goods',
    procurementNature: ['goods_project', 'consumables'],
    patterns: [/耗材/, /办公用品/, /低值易耗品/, /纸张/, /复印纸/, /硒鼓/, /墨盒/, /碳粉/, /文具/],
    priority: 28
  },
  {
    objectType: 'it_software_system',
    objectName: '软件/信息系统',
    primaryCategory: 'it',
    procurementNature: ['it_project'],
    patterns: [/软件/, /应用系统/, /业务系统/, /管理系统/, /信息系统/, /系统开发/, /系统集成/, /数字化/],
    priority: 28
  },
  {
    objectType: 'it_platform',
    objectName: '信息化平台',
    primaryCategory: 'it',
    procurementNature: ['it_project', 'platform_project'],
    patterns: [/平台/, /平台建设/, /服务平台/, /管理平台/, /数据平台/, /云平台/],
    priority: 28
  },
  {
    objectType: 'it_network',
    objectName: '网络/信息化基础设施',
    primaryCategory: 'it',
    procurementNature: ['it_project', 'network_project'],
    patterns: [/网络/, /网络设备/, /网络建设/, /交换机/, /路由器/, /防火墙/, /无线网/, /专线/],
    priority: 30
  },
  {
    objectType: 'it_server_hardware',
    objectName: '服务器/存储等信息化设备',
    primaryCategory: 'it',
    procurementNature: ['it_project', 'it_hardware'],
    patterns: [/服务器/, /存储设备/, /机房设备/, /数据中心/, /云资源/, /云服务/],
    priority: 32
  },
  {
    objectType: 'operations_maintenance_service',
    objectName: '运维/维护服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'operations_maintenance'],
    patterns: [/运维/, /运行维护/, /维护服务/, /系统维护/, /软件维护/, /网络维护/, /设备维护/, /维保/],
    priority: 34
  },
  {
    objectType: 'property_service',
    objectName: '物业服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'property_service'],
    patterns: [/物业/, /物业服务/, /保洁/, /卫生保洁/, /楼宇管理/, /后勤服务/],
    priority: 30
  },
  {
    objectType: 'green_maintenance_service',
    objectName: '绿化养护服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'green_maintenance'],
    patterns: [/绿化养护/, /绿化维护/, /绿化保养/, /园林养护/, /绿植养护/, /绿植租摆/],
    priority: 34
  },
  {
    objectType: 'consulting_service',
    objectName: '咨询服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'consulting_service'],
    patterns: [/咨询/, /咨询服务/, /规划咨询/, /管理咨询/, /法律服务/, /造价咨询/],
    priority: 26
  },
  {
    objectType: 'audit_service',
    objectName: '审计服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'audit_service'],
    patterns: [/审计/, /审计服务/, /财务审计/, /专项审计/, /结算审计/],
    priority: 28
  },
  {
    objectType: 'appraisal_service',
    objectName: '评估服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'appraisal_service'],
    patterns: [/评估/, /评估服务/, /资产评估/, /绩效评价/, /第三方评价/],
    priority: 28
  },
  {
    objectType: 'training_service',
    objectName: '培训服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'training_service'],
    patterns: [/培训/, /培训服务/, /专题培训/, /业务培训/, /课程服务/],
    priority: 28
  },
  {
    objectType: 'catering_service',
    objectName: '餐饮服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'catering_service'],
    patterns: [/餐饮/, /食堂/, /配餐/, /餐饮服务/, /伙食保障/],
    priority: 30
  },
  {
    objectType: 'security_service',
    objectName: '安保服务',
    primaryCategory: 'service',
    procurementNature: ['service_project', 'security_service'],
    patterns: [/安保/, /保安/, /门卫/, /安保服务/, /秩序维护/, /安防巡逻/],
    priority: 30
  },
  {
    objectType: 'renovation_repair_project',
    objectName: '修缮/装修/整修工程',
    primaryCategory: 'engineering',
    procurementNature: ['construction_project', 'renovation_repair'],
    patterns: [/修缮/, /装修/, /装修改造/, /改造工程/, /维修改造/, /整修/, /维修工程/, /营房整修/, /营房维修/, /营房改造/],
    priority: 32
  },
  {
    objectType: 'new_construction_project',
    objectName: '新建工程',
    primaryCategory: 'engineering',
    procurementNature: ['construction_project', 'new_construction'],
    patterns: [/新建/, /新建工程/, /新建项目/, /扩建/, /土建/, /基建/],
    excludePatterns: [/平台建设/, /网络建设/, /信息化建设/],
    priority: 30
  },
  {
    objectType: 'green_engineering_project',
    objectName: '绿化工程',
    primaryCategory: 'engineering',
    procurementNature: ['construction_project', 'green_engineering'],
    patterns: [/绿化工程/, /绿化施工/, /绿化改造/, /绿化建设/, /景观绿化/, /园林工程/],
    priority: 36
  },
  {
    objectType: 'barracks_project',
    objectName: '营房工程',
    primaryCategory: 'engineering',
    procurementNature: ['construction_project', 'barracks_project'],
    patterns: [/营房/, /营区工程/, /营房工程/, /营区改造/, /营区整修/],
    priority: 24
  },
  {
    objectType: 'construction_project',
    objectName: '建设工程/施工项目',
    primaryCategory: 'engineering',
    procurementNature: ['construction_project'],
    patterns: [/工程/, /施工/, /建设工程/, /安装工程/, /建筑工程/],
    excludePatterns: [/软件工程/, /系统工程/, /网络工程/],
    priority: 18
  },
  {
    objectType: 'professional_service',
    objectName: '专业服务',
    primaryCategory: 'service',
    procurementNature: ['service_project'],
    patterns: [/服务(?!器)/, /监理/, /咨询/, /审计/, /评估/, /物业/, /培训/],
    priority: 10
  }
];

const INTENT_PATTERNS = [
  {
    value: INTENTS.CHOOSE_PROCUREMENT_METHOD,
    weight: 0.92,
    patterns: [
      /采购方式/,
      /招标方式/,
      /怎么采购/,
      /如何采购/,
      /怎么弄/,
      /怎么办/,
      /走什么/,
      /采用什么方式/,
      /用什么方式/,
      /公开招标/,
      /竞争性磋商/,
      /竞争性谈判/,
      /询价采购/,
      /单一来源/
    ]
  },
  {
    value: INTENTS.REQUIRED_DOCUMENTS,
    weight: 0.86,
    patterns: [/材料/, /资料/, /文件/, /清单/, /需要提交/, /准备哪些/, /哪些材料/, /申报表/, /申请表/]
  },
  {
    value: INTENTS.LEGAL_BASIS,
    weight: 0.84,
    patterns: [/依据/, /法律依据/, /法规依据/, /政策依据/, /哪条/, /条款/, /规定/, /制度依据/]
  },
  {
    value: INTENTS.RISK_CHECK,
    weight: 0.82,
    patterns: [/风险/, /合规/, /违规/, /是否合法/, /能不能/, /是否可以/, /审计/, /质疑/, /投诉/]
  },
  {
    value: INTENTS.EXPLAIN_PROCESS,
    weight: 0.8,
    patterns: [/流程/, /步骤/, /怎么走/, /怎么办理/, /办理/, /程序/, /环节/]
  }
];

const REGION_PATTERN = /(北京|天津|上海|重庆|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|台湾|内蒙古|广西|西藏|宁夏|新疆|香港|澳门|省|市|自治区|自治州|区县|县)/;
const CATALOG_STATUS_PATTERN = /(集中采购目录|集采目录|采购目录|目录内|目录外|未列入目录|不在目录|在目录|非目录|分散采购|集采)/;

function normalizeQuestion(question) {
  return String(question ?? '').trim();
}

function uniqueSorted(values) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, 'en'));
}

function hasAny(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

function getMatchedKeywords(text, patterns) {
  return patterns
    .map((pattern) => {
      pattern.lastIndex = 0;
      const match = pattern.exec(text);
      return match?.[0] ?? null;
    })
    .filter(Boolean);
}

function detectIntent(text) {
  const scores = INTENT_PATTERNS.map((intent) => {
    const matches = intent.patterns
      .filter((pattern) => pattern.test(text))
      .map((pattern) => pattern.source);

    return {
      intent: intent.value,
      score: matches.length > 0 ? intent.weight + Math.min(matches.length - 1, 3) * 0.02 : 0,
      matches
    };
  }).sort((a, b) => b.score - a.score || a.intent.localeCompare(b.intent, 'en'));

  const best = scores[0];
  if (!best || best.score === 0) {
    return { intent: INTENTS.GENERAL, confidence: 0.4, matchedKeywords: [] };
  }

  return {
    intent: best.intent,
    confidence: Number(Math.min(best.score, 0.98).toFixed(2)),
    matchedKeywords: best.matches
  };
}

function parseChineseNumber(raw) {
  const normalized = raw.replace(/,/g, '').trim();
  const numericMatch = normalized.match(/\d+(?:\.\d+)?/);
  if (!numericMatch) return null;

  const value = Number(numericMatch[0]);
  if (!Number.isFinite(value)) return null;

  if (/千万/.test(normalized)) return Math.round(value * 10000000);
  if (/百万/.test(normalized)) return Math.round(value * 1000000);
  if (/万/.test(normalized)) return Math.round(value * 10000);
  if (/千/.test(normalized)) return Math.round(value * 1000);
  return Math.round(value);
}

function extractAmount(text) {
  const amountPattern = /(?:人民币|预算|金额|采购金额|合同金额|约|大概|总价|单价)?\s*(\d+(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(千万|百万元|百万|万元|万|千元|千|元)?/g;
  const matches = [];
  let match;

  while ((match = amountPattern.exec(text)) !== null) {
    const raw = match[0].trim();
    const unit = match[2] ?? '';
    const nextChar = text[amountPattern.lastIndex] ?? '';

    if (!raw || (!unit && !/[金额价预算]\s*$/.test(raw) && nextChar !== '元')) continue;

    const yuan = parseChineseNumber(raw);
    if (yuan !== null) {
      matches.push({ raw, yuan });
    }
  }

  if (matches.length === 0) {
    return { raw: null, valueYuan: null };
  }

  matches.sort((a, b) => b.yuan - a.yuan || a.raw.localeCompare(b.raw, 'zh-Hans-CN'));
  return {
    raw: matches[0].raw,
    valueYuan: matches[0].yuan
  };
}

function detectCategory(text) {
  const procurementObject = detectProcurementObject(text);
  if (procurementObject.primaryCategory) return procurementObject.primaryCategory;

  for (const category of CATEGORY_PATTERNS) {
    if (hasAny(text, category.patterns)) return category.value;
  }
  return null;
}

function detectProcurementObject(text) {
  const matches = PROCUREMENT_OBJECT_PATTERNS.map((item) => {
    const excluded = item.excludePatterns ? hasAny(text, item.excludePatterns) : false;
    const matchedKeywords = excluded ? [] : getMatchedKeywords(text, item.patterns);
    const score = matchedKeywords.length * 10 + (item.priority ?? 0);

    return {
      ...item,
      matchedKeywords,
      score,
      matchedCount: matchedKeywords.length
    };
  }).filter((item) => item.matchedCount > 0);

  if (matches.length === 0) {
    return {
      primaryCategory: null,
      objectType: null,
      objectName: '',
      procurementNature: [],
      confidence: 0,
      matchedKeywords: []
    };
  }

  matches.sort((a, b) => b.score - a.score || b.matchedCount - a.matchedCount || a.objectType.localeCompare(b.objectType, 'en'));
  const best = matches[0];
  return {
    primaryCategory: best.primaryCategory,
    objectType: best.objectType,
    objectName: best.objectName,
    procurementNature: best.procurementNature,
    confidence: Number((best.confidence ?? Math.min(0.72 + best.matchedCount * 0.08 + (best.priority ?? 0) * 0.002, 0.96)).toFixed(2)),
    matchedKeywords: best.matchedKeywords
  };
}

function detectFlags(text) {
  const procurementObject = detectProcurementObject(text);
  const isOfficeEquipment = procurementObject.procurementNature.includes('office_equipment');

  return {
    computer: /电脑|台式机|笔记本|计算机/.test(text),
    officeEquipment: isOfficeEquipment || /办公设备|打印机|复印机|扫描仪|传真机|办公家具/.test(text),
    urgent: hasAffirmedSpecialFlag(text, 'urgent', /紧急|急需|应急|抢险|救灾|突发|立即|马上/),
    singleSource: hasAffirmedSpecialFlag(text, 'singleSource', /单一来源|唯一供应商|只能从|独家|专利|不可替代/),
    imported: hasAffirmedSpecialFlag(text, 'imported', /进口|境外|国外|海外/),
    confidential: hasAffirmedSpecialFlag(text, 'confidential', /涉密|保密|秘密|机密|绝密/)
  };
}

function detectMissingFields(text, intent) {
  const missing = [];

  if (intent === INTENTS.CHOOSE_PROCUREMENT_METHOD) {
    if (!REGION_PATTERN.test(text)) missing.push('region');
    if (!CATALOG_STATUS_PATTERN.test(text)) missing.push('catalogStatus');
  }

  return missing;
}

function collectMatchedKeywords(text, intentMatches, category, flags) {
  const keywords = [...intentMatches];
  const procurementObject = detectProcurementObject(text);

  if (category) keywords.push(`category:${category}`);
  if (procurementObject.objectType) keywords.push(`object:${procurementObject.objectType}`);
  for (const nature of procurementObject.procurementNature || []) {
    keywords.push(`nature:${nature}`);
  }

  for (const key of FLAG_KEYS) {
    if (flags[key]) keywords.push(`flag:${key}`);
  }

  if (REGION_PATTERN.test(text)) keywords.push('field:region');
  if (CATALOG_STATUS_PATTERN.test(text)) keywords.push('field:catalogStatus');

  return uniqueSorted(keywords);
}

export function extractQuestionSlots(question) {
  const text = normalizeQuestion(question);
  const { intent, confidence, matchedKeywords: intentMatches } = detectIntent(text);
  const amount = extractAmount(text);
  const procurementObject = detectProcurementObject(text);
  const category = procurementObject.primaryCategory || detectCategory(text);
  const flags = detectFlags(text);
  const missingFields = detectMissingFields(text, intent);

  return {
    intent,
    amount,
    category,
    procurementObject,
    flags,
    missingFields,
    confidence: Number(Math.max(confidence, procurementObject.confidence || 0).toFixed(2)),
    matchedKeywords: collectMatchedKeywords(text, intentMatches, category, flags)
  };
}

export default extractQuestionSlots;
