const ROUTES = Object.freeze({
  PROCESS_GUIDANCE: 'process_guidance',
  METHOD_DECISION: 'method_decision',
  POLICY_LOOKUP: 'policy_lookup',
  SPECIAL_SCENARIO: 'special_scenario',
  RISK_CHECK: 'risk_check',
  MATERIALS: 'materials',
  OFF_TOPIC: 'off_topic'
});

const DOMAIN_RELEVANCE = Object.freeze({
  PROCUREMENT_RELATED: 'procurement_related',
  MAYBE_RELATED: 'maybe_related',
  OFF_TOPIC: 'off_topic'
});

const PROCUREMENT_TERMS = [
  /采购/, /招标/, /投标/, /评标/, /开标/, /中标/, /成交/, /供应商/,
  /采购人/, /代理机构/, /采购文件/, /响应文件/, /合同/, /验收/,
  /质疑/, /投诉/, /专家/, /评审/, /集采/, /集中采购目录/, /框架协议/,
  /电子卖场/, /协议供货/, /单一来源/, /询价/, /竞争性谈判/, /竞争性磋商/,
  /公开招标/, /应急采购/, /涉密/, /进口产品/
];

const PROCUREMENT_OBJECT_TERMS = [
  /电脑/, /办公设备/, /服务器/, /软件/, /系统/, /物业/, /绿化/,
  /营房/, /工程/, /修缮/, /装修/, /整修/, /服务/, /设备/, /家具/,
  /车辆/, /耗材/, /安保/, /餐饮/, /培训/, /咨询/, /审计/, /评估/
];

const INTERNAL_POLICY_TERMS = [
  /\u4ef7\u683c\u865a\u9ad8/,
  /\u8ffd\u7f34/,
  /\u4f9d\u89c4/,
  /\u8c03\u67e5\u6838\u5b9e/,
  /\u5904\u7406\u6743\u9650/,
  /\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8/,
  /\u8fdd\u89c4\u5904\u7406/,
  /\u4ece\u8f7b\u5904\u7406/,
  /\u52a0\u91cd\u5904\u7406/,
  /\u62d2\u4e0d\u7f34\u4ed8/,
  /\u9000\u56de/,
  /\u91cd\u5927\u635f\u5931/,
  /\u6027\u8d28\u6076\u52a3/,
  /\u95ee\u9898\u5904\u7406/
];

const ROUTE_RULES = [
  {
    route: ROUTES.SPECIAL_SCENARIO,
    confidence: 0.9,
    patterns: [
      /评标.*专家.*(身体不适|生病|请假|离场|缺席|回避)/,
      /专家.*(身体不适|生病|请假|离场|缺席|回避)/,
      /(评审|评标).*(中断|暂停|终止|重新抽取|补抽)/,
      /(中标|成交).{0,10}(公示|公告|候选|结果).{0,18}(举报|反馈|异议|质疑|投诉|问题|反映)/,
      /(公示|公告).{0,10}(期|期间).{0,18}(举报|反馈|异议|质疑|投诉|问题|反映)/,
      /(举报|反馈|异议|质疑|投诉|反映).{0,18}(中标|成交).{0,10}(公示|公告|候选|结果)/,
      /(开标|评标|评审|定标|合同履行|验收).*(怎么办|怎么处理|如何处理|能否|是否可以)/,
      /突发|特殊情况|异常情况/
    ],
    keywords: ['评标过程', '评审专家', '中断处置', '结果公告异议质疑', '特殊情形']
  },
  {
    route: ROUTES.POLICY_LOOKUP,
    confidence: 0.88,
    patterns: [
      /怎么规定/, /如何规定/, /规定是什么/, /政策/, /法规/, /制度/,
      /依据/, /哪条/, /条款/, /适用条件/, /适用情形/, /应急采购/,
      /单一来源.*条件/, /进口产品.*规定/
    ],
    keywords: ['政策规定', '法律依据', '适用条件']
  },
  {
    route: ROUTES.RISK_CHECK,
    confidence: 0.86,
    patterns: [/风险/, /合规/, /违规/, /违法/, /审计/, /能不能/, /是否可以/, /注意事项/, /规避/],
    keywords: ['合规风险', '风险判断']
  },
  {
    route: ROUTES.MATERIALS,
    confidence: 0.84,
    patterns: [/材料/, /资料/, /文件/, /清单/, /提交/, /准备哪些/, /需要什么/, /证明材料/],
    keywords: ['材料清单', '文件要求']
  },
  {
    route: ROUTES.PROCESS_GUIDANCE,
    confidence: 0.84,
    patterns: [/流程/, /步骤/, /程序/, /怎么走/, /怎么办理/, /办理/, /操作流程/],
    keywords: ['流程办理', '采购程序']
  },
  {
    route: ROUTES.METHOD_DECISION,
    confidence: 0.82,
    patterns: [/采购方式/, /招标方式/, /怎么采购/, /如何采购/, /怎么弄/, /怎么办/, /走什么/, /采用什么方式/, /用什么方式/],
    keywords: ['采购方式', '方式判断']
  }
];

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function matchedSources(text, patterns) {
  return patterns.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source);
}

function inferDomainRelevance(text, slots = {}) {
  const procurementMatches = matchedSources(text, PROCUREMENT_TERMS);
  const internalPolicyMatches = matchedSources(text, INTERNAL_POLICY_TERMS);
  const objectMatches = matchedSources(text, PROCUREMENT_OBJECT_TERMS);
  const hasProcurementSlot = Boolean(slots?.category || slots?.procurementObject?.objectType || slots?.amount?.valueYuan);

  if (procurementMatches.length > 0) {
    return {
      domainRelevance: DOMAIN_RELEVANCE.PROCUREMENT_RELATED,
      score: 0.88,
      matches: procurementMatches
    };
  }

  if (internalPolicyMatches.length > 0) {
    return {
      domainRelevance: DOMAIN_RELEVANCE.PROCUREMENT_RELATED,
      score: 0.72,
      matches: internalPolicyMatches
    };
  }

  if (objectMatches.length > 0 || hasProcurementSlot) {
    return {
      domainRelevance: DOMAIN_RELEVANCE.MAYBE_RELATED,
      score: 0.62,
      matches: objectMatches
    };
  }

  return {
    domainRelevance: DOMAIN_RELEVANCE.OFF_TOPIC,
    score: 0.2,
    matches: []
  };
}

function inferRoute(text, domainRelevance) {
  if (domainRelevance === DOMAIN_RELEVANCE.OFF_TOPIC) {
    return {
      route: ROUTES.OFF_TOPIC,
      confidence: 0.9,
      matchedPatterns: [],
      keywords: ['非采购问题']
    };
  }

  const internalPolicyMatches = matchedSources(text, INTERNAL_POLICY_TERMS);
  if (internalPolicyMatches.length > 0) {
    const handlingPattern = /\u5904\u7406|\u8ffd\u7f34|\u4ece\u8f7b|\u52a0\u91cd|\u62d2\u4e0d\u7f34\u4ed8|\u8c03\u67e5\u6838\u5b9e/;
    return {
      route: handlingPattern.test(text) ? ROUTES.RISK_CHECK : ROUTES.POLICY_LOOKUP,
      confidence: 0.86,
      matchedPatterns: internalPolicyMatches,
      keywords: [
        '\u5185\u90e8\u5236\u5ea6',
        '\u95ee\u9898\u5904\u7406',
        '\u8fdd\u89c4\u5904\u7406',
        '\u8ffd\u7f34\u5904\u7406'
      ]
    };
  }

  for (const rule of ROUTE_RULES) {
    const matches = matchedSources(text, rule.patterns);
    if (matches.length > 0) {
      return {
        route: rule.route,
        confidence: Number(Math.min(rule.confidence + (matches.length - 1) * 0.02, 0.96).toFixed(2)),
        matchedPatterns: matches,
        keywords: rule.keywords
      };
    }
  }

  return {
    route: domainRelevance === DOMAIN_RELEVANCE.MAYBE_RELATED ? ROUTES.PROCESS_GUIDANCE : ROUTES.POLICY_LOOKUP,
    confidence: domainRelevance === DOMAIN_RELEVANCE.MAYBE_RELATED ? 0.58 : 0.62,
    matchedPatterns: [],
    keywords: domainRelevance === DOMAIN_RELEVANCE.MAYBE_RELATED ? ['采购事项确认'] : ['政策查询']
  };
}

function buildClarificationQuestions(route, slots = {}, text = '') {
  const questions = [];
  const procurementObject = slots?.procurementObject || {};
  const nature = procurementObject.procurementNature || [];

  if (route === ROUTES.OFF_TOPIC) {
    return ['您是否想咨询政府采购相关事项，例如采购方式、采购流程、评审、合同、质疑投诉或特殊情形处理？'];
  }

  if (procurementObject.primaryCategory === 'ambiguous' || nature.includes('possible_service') || nature.includes('possible_engineering')) {
    questions.push('请先确认该事项更接近服务采购还是工程/施工/改造项目。');
  }

  if ([ROUTES.PROCESS_GUIDANCE, ROUTES.METHOD_DECISION].includes(route)) {
    if (!slots?.category || procurementObject.primaryCategory === 'ambiguous') {
      questions.push('请确认采购对象类型：货物、服务、工程还是信息化项目。');
    }
    if (!slots?.amount?.valueYuan) {
      questions.push('请补充预算金额或估算金额。');
    }
    if (!/(国家级|中央|省级|市级|县级|军队|部队|高校|医院|单位层级|本级|省|市|县)/.test(text)) {
      questions.push('请补充适用地区、单位层级或是否属于特殊机构。');
    }
  }

  if (route === ROUTES.SPECIAL_SCENARIO && !/(开标|评标|评审|定标|合同|验收|质疑|投诉|异议|举报|反馈|中标|成交|公示|公告)/.test(text)) {
    questions.push('请补充特殊情形发生的采购阶段，例如开标、评标、定标、合同履行或验收。');
  }

  return unique(questions).slice(0, 3);
}

function buildReason(route, domainRelevance, slots = {}) {
  if (route === ROUTES.OFF_TOPIC) return '问题未识别出政府采购相关语义。';

  const objectName = slots?.procurementObject?.objectName || slots?.category || '采购事项';
  const routeText = {
    [ROUTES.PROCESS_GUIDANCE]: '流程办理',
    [ROUTES.METHOD_DECISION]: '采购方式判断',
    [ROUTES.POLICY_LOOKUP]: '政策规定查询',
    [ROUTES.SPECIAL_SCENARIO]: '特殊情形处置',
    [ROUTES.RISK_CHECK]: '风险合规判断',
    [ROUTES.MATERIALS]: '材料/文件要求'
  }[route] || '采购问答';

  return `问题被识别为${domainRelevance === DOMAIN_RELEVANCE.MAYBE_RELATED ? '可能相关的' : ''}${routeText}，采购对象为${objectName}。`;
}

function suppressResolvedClarifications(route, slots = {}, questions = []) {
  if (![ROUTES.PROCESS_GUIDANCE, ROUTES.METHOD_DECISION].includes(route)) return questions;

  const missing = new Set(slots?.missingFields || []);
  const object = slots?.procurementObject || {};
  const objectResolved = Boolean(slots?.category) && object.primaryCategory !== 'ambiguous';
  const amountResolved = Boolean(slots?.amount?.valueYuan);
  const regionResolved = !missing.has('region');
  const catalogResolved = !missing.has('catalogStatus');

  if (objectResolved && amountResolved && regionResolved && catalogResolved) {
    return [];
  }

  return questions;
}

export function routeQuestion(question = '', slots = {}) {
  const text = normalizeText(question);
  const domain = inferDomainRelevance(text, slots);
  const route = inferRoute(text, domain.domainRelevance);
  const clarificationQuestions = suppressResolvedClarifications(
    route.route,
    slots,
    buildClarificationQuestions(route.route, slots, text)
  );

  return {
    domainRelevance: domain.domainRelevance,
    route: route.route,
    confidence: Number(Math.max(domain.score, route.confidence).toFixed(2)),
    reason: buildReason(route.route, domain.domainRelevance, slots),
    clarificationNeeded: clarificationQuestions.length > 0,
    clarificationQuestions,
    keywords: unique([...domain.matches, ...route.keywords, ...route.matchedPatterns]).slice(0, 12),
    trace: {
      domainMatches: domain.matches,
      routeMatches: route.matchedPatterns
    }
  };
}

export { ROUTES, DOMAIN_RELEVANCE };

export default {
  routeQuestion,
  ROUTES,
  DOMAIN_RELEVANCE
};
