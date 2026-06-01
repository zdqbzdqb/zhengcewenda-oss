import crypto from 'crypto';
import { randomUUID } from 'crypto';

const CJK_NUMERAL = '一二三四五六七八九十百千万零〇两0-9';

function stableHash(value = '') {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 12);
}

function safeJson(value) {
  return JSON.stringify(value || []);
}

function normalizeText(text = '') {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
}

function normalizeInline(text = '') {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, match => `\\${match}`);
}

function extractKeywords(text = '', extra = []) {
  const generic = new Set(['规定', '办法', '管理', '政府采购', '采购', '应当', '可以', '不得', '进行', '有关']);
  const matches = String(text).match(/[A-Za-z0-9_]{2,}|[\u4e00-\u9fa5]{2,10}/g) || [];
  const expanded = [];
  const raw = String(text || '');
  if (/\u7ecf\u8d39|\u9650\u989d|\u6570\u989d|\u91d1\u989d|\u9884\u7b97|\u6807\u51c6|\u62db\u6807\u9650\u989d|\u591a\u5c11\u94b1/.test(raw)) {
    expanded.push(
      '\u7ecf\u8d39\u9650\u989d',
      '\u91c7\u8d2d\u9650\u989d\u6807\u51c6',
      '\u5206\u6563\u91c7\u8d2d\u9650\u989d',
      '\u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6',
      '\u9884\u7b97\u91d1\u989d',
      '\u4e07\u5143'
    );
  }
  if (/\u6d41\u7a0b|\u6b65\u9aa4|\u7a0b\u5e8f|\u529e\u7406|\u5ba1\u6279|\u5907\u6848|\u6750\u6599|\u8d44\u6599|\u8868\u683c|\u6e05\u5355/.test(raw)) {
    expanded.push(
      '\u529e\u7406\u8def\u5f84',
      '\u529e\u7406\u6d41\u7a0b',
      '\u6d41\u7a0b\u6b65\u9aa4',
      '\u5ba1\u6279',
      '\u5907\u6848',
      '\u63d0\u4ea4\u6750\u6599',
      '\u8d44\u6599\u6e05\u5355',
      '\u8868\u683c'
    );
  }
  if (/\u4ef7\u683c\u865a\u9ad8|\u8ffd\u7f34|\u4f9d\u89c4|\u8c03\u67e5\u6838\u5b9e|\u5904\u7406\u6743\u9650|\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8|\u8fdd\u89c4\u5904\u7406|\u4ece\u8f7b|\u52a0\u91cd|\u62d2\u4e0d\u7f34\u4ed8|\u91cd\u5927\u635f\u5931|\u6027\u8d28\u6076\u52a3|\u95ee\u9898\u5904\u7406/.test(raw)) {
    expanded.push(
      '\u4ef7\u683c\u865a\u9ad8',
      '\u95ee\u9898\u5904\u7406',
      '\u8ffd\u7f34\u6b3e\u9879',
      '\u4f9d\u89c4\u8ffd\u7f34',
      '\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8',
      '\u8c03\u67e5\u6838\u5b9e',
      '\u4f9d\u89c4\u5904\u7406',
      '\u8fdd\u89c4\u5904\u7406',
      '\u4ece\u8f7b\u5904\u7406',
      '\u52a0\u91cd\u5904\u7406',
      '\u62d2\u4e0d\u7f34\u4ed8',
      '\u91cd\u5927\u635f\u5931',
      '\u6027\u8d28\u6076\u52a3'
    );
  }
  return [...new Set([...extra, ...matches, ...expanded]
    .map(item => String(item).trim())
    .filter(item => item.length >= 2 && !generic.has(item)))]
    .slice(0, 24);
}

function pageIdFor(slug) {
  return `wiki-${stableHash(slug)}`;
}

function makeSlug(...parts) {
  const raw = parts.filter(Boolean).join(':');
  return `${parts[0] || 'page'}-${stableHash(raw)}`;
}

function truncate(text = '', limit = 1200) {
  const normalized = normalizeText(text);
  return normalized.length > limit ? `${normalized.slice(0, limit)}……` : normalized;
}

function chapterTitleFromClause(clause = {}) {
  const chapter = normalizeInline(clause.chapter || '');
  if (!chapter) return '未分章条款';
  return chapter.split('/')[0].trim() || chapter;
}

function groupClausesByChapter(clauses = []) {
  const groups = new Map();
  for (const clause of clauses) {
    const chapter = chapterTitleFromClause(clause);
    if (!groups.has(chapter)) groups.set(chapter, []);
    groups.get(chapter).push(clause);
  }
  return [...groups.entries()].map(([chapter, items]) => ({ chapter, clauses: items }));
}

function toPage({ sourceRegulationId, slug, title, pageType, summary, content, keywords = [], sourceRefs = [], outLinks = [] }) {
  const id = pageIdFor(slug);
  const keywordList = extractKeywords(`${title}\n${summary}\n${content}`, keywords);
  return {
    id,
    sourceRegulationId,
    slug,
    title,
    pageType,
    summary: truncate(summary, 1000),
    content: truncate(content, 8000),
    keywords: keywordList,
    keywordsText: keywordList.join(' '),
    sourceRefs,
    outLinks,
    charCount: normalizeText(content).length
  };
}

function buildLawSummaryPage(regulation, clauses) {
  const clauseCount = clauses.length;
  const chapterGroups = groupClausesByChapter(clauses);
  const chapterLines = chapterGroups.slice(0, 30).map(group => `- ${group.chapter}：${group.clauses.length} 条`).join('\n');
  const summary = `${regulation.title} 的法规总览页，包含 ${clauseCount || '若干'} 条可追溯条款，用于从法规整体层面理解适用范围、章节结构和主要制度。`;
  const content = `# ${regulation.title}

## 用途
本页是法规总览页，用于在问答时先获得法规层级背景，再回溯具体条款。

## 章节结构
${chapterLines || '- 暂未识别章节结构'}

## 原文摘要
${truncate(regulation.content, 1800)}`;

  return toPage({
    sourceRegulationId: regulation.id,
    slug: makeSlug('law', regulation.id, regulation.title),
    title: `${regulation.title}：法规总览`,
    pageType: 'law_summary',
    summary,
    content,
    keywords: [regulation.title, '法规总览', '政府采购'],
    sourceRefs: [{ regulationId: regulation.id, sourceTitle: regulation.title, role: 'source_law' }]
  });
}

function buildChapterPages(regulation, clauses, lawPage) {
  return groupClausesByChapter(clauses).map(group => {
    const clauseLines = group.clauses.slice(0, 80)
      .map(clause => `- 第${clause.clauseNumber || '-'}条：${normalizeInline(clause.fullText || clause.content).slice(0, 90)}`)
      .join('\n');
    const content = `# ${group.chapter}

## 所属法规
[[${lawPage.slug}|${regulation.title}]]

## 本章条款
${clauseLines}`;
    return toPage({
      sourceRegulationId: regulation.id,
      slug: makeSlug('chapter', regulation.id, group.chapter),
      title: `${regulation.title}：${group.chapter}`,
      pageType: 'chapter_summary',
      summary: `${group.chapter} 包含 ${group.clauses.length} 条条款。`,
      content,
      keywords: [regulation.title, group.chapter],
      sourceRefs: group.clauses.map(clause => ({
        regulationId: regulation.id,
        clauseId: clause.id,
        clauseNumber: clause.clauseNumber,
        sourceTitle: regulation.title,
        role: 'chapter_clause'
      })),
      outLinks: [lawPage.slug]
    });
  });
}

function buildArticlePages(regulation, clauses, lawPage) {
  return clauses.map(clause => {
    const fullText = clause.fullText || clause.content || '';
    const title = `${regulation.title} 第${clause.clauseNumber || '-'}条`;
    const content = `# ${title}

## 所属法规
[[${lawPage.slug}|${regulation.title}]]

## 所属章节
${chapterTitleFromClause(clause)}

## 条文原文
${fullText}`;
    return toPage({
      sourceRegulationId: regulation.id,
      slug: makeSlug('article', regulation.id, clause.clauseNumber, fullText.slice(0, 60)),
      title,
      pageType: 'article_explain',
      summary: normalizeInline(fullText).slice(0, 220),
      content,
      keywords: [regulation.title, `第${clause.clauseNumber}条`, chapterTitleFromClause(clause)],
      sourceRefs: [{
        regulationId: regulation.id,
        clauseId: clause.id,
        clauseNumber: clause.clauseNumber,
        sourceTitle: regulation.title,
        role: 'direct_clause'
      }],
      outLinks: [lawPage.slug]
    });
  });
}

function findClauses(clauses, predicate) {
  return clauses.filter(clause => predicate(`${clause.title || ''}\n${clause.fullText || clause.content || ''}`));
}

const STAGE_DEFS = [
  {
    key: 'procurement_document',
    label: '采购文件/采购公告阶段',
    terms: [/采购文件/, /采购公告/, /资格预审文件/, /招标文件/, /谈判文件/, /磋商文件/, /询价通知书/],
    keywords: ['采购文件', '采购公告', '资格预审文件', '招标文件']
  },
  {
    key: 'method_publicity',
    label: '采购方式公示阶段',
    terms: [/单一来源采购方式公示/, /采购方式公示/, /公示/],
    keywords: ['采购方式公示', '单一来源公示']
  },
  {
    key: 'opening_review',
    label: '开标/评审阶段',
    terms: [/开标/, /评标/, /评审/, /评标委员会/, /评审专家/, /谈判小组/, /磋商小组/, /询价小组/],
    keywords: ['开标', '评审', '评标委员会', '评审专家']
  },
  {
    key: 'award_notice',
    label: '中标/成交结果公告阶段',
    terms: [/中标结果公告/, /成交结果公告/, /中标公告/, /成交公告/, /中标通知书/, /成交供应商/],
    keywords: ['中标结果公告', '成交结果公告', '中标通知书']
  },
  {
    key: 'contract',
    label: '合同签订/履约阶段',
    terms: [/合同/, /签订/, /履约/, /变更合同/, /追加采购/, /解除合同/],
    keywords: ['合同签订', '合同履行', '合同变更']
  },
  {
    key: 'acceptance',
    label: '验收/支付阶段',
    terms: [/验收/, /履约验收/, /支付/, /资金支付/, /验收书/],
    keywords: ['履约验收', '验收', '支付']
  },
  {
    key: 'challenge_complaint',
    label: '质疑/投诉处理阶段',
    terms: [/质疑/, /投诉/, /质疑函/, /投诉书/, /财政部门/, /权益受到损害/],
    keywords: ['质疑', '投诉', '财政部门']
  },
  {
    key: 'demand_management',
    label: '采购需求管理阶段',
    terms: [/采购需求/, /需求调查/, /需求审查/, /采购实施计划/, /风险控制/],
    keywords: ['采购需求', '需求调查', '需求审查']
  }
];

const ISSUE_DEFS = [
  {
    key: 'objection_challenge',
    label: '收到异议、质疑、投诉或举报线索',
    terms: [/异议/, /质疑/, /投诉/, /举报/, /反映/, /反馈/, /书面意见/, /权益受到损害/],
    keywords: ['异议', '质疑', '投诉', '举报', '权益受到损害']
  },
  {
    key: 'correction_clarification',
    label: '需要澄清、修改、更正或补正',
    terms: [/澄清/, /修改/, /更正/, /补正/, /说明/, /答复/],
    keywords: ['澄清', '修改', '更正', '补正', '答复']
  },
  {
    key: 'interruption_restart',
    label: '程序暂停、中止、终止、废标或重新组织',
    terms: [/暂停/, /中止/, /终止/, /废标/, /停止/, /重新招标/, /重新评审/, /重新组建/, /重新开展/],
    keywords: ['暂停', '中止', '终止', '废标', '重新组织']
  },
  {
    key: 'eligibility_validity',
    label: '资格、符合性或响应有效性异常',
    terms: [/资格/, /符合性/, /实质性响应/, /无效投标/, /响应无效/, /供应商不足/, /不足三家/],
    keywords: ['资格审查', '符合性审查', '无效投标', '供应商不足']
  },
  {
    key: 'expert_committee',
    label: '专家、评审委员会或小组成员异常',
    terms: [/专家/, /评审专家/, /评标委员会成员/, /谈判小组/, /磋商小组/, /询价小组/, /回避/, /缺席/, /健康/],
    keywords: ['评审专家', '评标委员会', '回避', '缺席']
  },
  {
    key: 'time_limit',
    label: '期限、公告期或工作日要求',
    terms: [/期限/, /公告期限/, /公示期/, /工作日/, /之日起/, /期满/],
    keywords: ['期限', '公告期限', '公示期', '工作日']
  },
  {
    key: 'approval_record',
    label: '审批、备案、报告或留痕要求',
    terms: [/批准/, /审批/, /备案/, /报告/, /报送/, /记录/, /归档/, /留存/],
    keywords: ['审批', '备案', '报告', '记录', '归档']
  },
  {
    key: 'contract_acceptance_risk',
    label: '合同、履约、验收或支付异常',
    terms: [/履约/, /验收/, /支付/, /违约/, /变更/, /解除/, /赔偿/, /质量/],
    keywords: ['履约', '验收', '支付', '违约', '变更']
  }
];

function countPatternMatches(text, patterns = []) {
  return patterns.reduce((count, pattern) => count + (pattern.test(text) ? 1 : 0), 0);
}

function scenarioHandlingNotes(stage, issue) {
  const notes = [
    '先确认事项发生的采购阶段、提出主体、来件形式和是否影响采购结果。',
    '将问题分流为质疑投诉、异议反馈、违法违规线索、程序异常或内部管理事项，避免用同一口径处理所有问题。',
    '核对本法规相关条款、本级制度、采购文件和平台规则，形成书面处理记录。'
  ];

  if (issue.key === 'objection_challenge') {
    notes.push('涉及供应商权益受损的，应优先核对质疑、投诉主体资格、期限、书面材料和答复职责。');
  }
  if (issue.key === 'interruption_restart') {
    notes.push('涉及暂停、中止、终止、废标或重新组织的，应先确认法定触发条件，做好资料封存、公告告知和审批备案。');
  }
  if (issue.key === 'expert_committee') {
    notes.push('涉及专家或评审小组成员异常的，应重点核对成员组成、回避、补足、更换和既有评审意见效力。');
  }
  if (stage.key === 'contract' || stage.key === 'acceptance') {
    notes.push('进入合同、履约、验收或支付阶段后，不宜简单回退到采购方式判断，应结合合同约定、验收规则和违约责任处理。');
  }

  return notes;
}

function shouldSkipMinedScenario(stage, issue) {
  return (
    (stage.key === 'award_notice' && issue.key === 'objection_challenge') ||
    (stage.key === 'opening_review' && issue.key === 'expert_committee') ||
    (stage.key === 'method_publicity' && issue.key === 'objection_challenge')
  );
}

const ALLOWED_STAGE_ISSUES = {
  procurement_document: new Set([
    'objection_challenge',
    'correction_clarification',
    'eligibility_validity',
    'time_limit',
    'approval_record'
  ]),
  method_publicity: new Set([
    'objection_challenge',
    'time_limit',
    'approval_record'
  ]),
  opening_review: new Set([
    'objection_challenge',
    'interruption_restart',
    'eligibility_validity',
    'expert_committee',
    'approval_record'
  ]),
  award_notice: new Set([
    'objection_challenge',
    'correction_clarification',
    'time_limit',
    'approval_record'
  ]),
  contract: new Set([
    'objection_challenge',
    'time_limit',
    'approval_record',
    'contract_acceptance_risk'
  ]),
  acceptance: new Set([
    'objection_challenge',
    'approval_record',
    'contract_acceptance_risk'
  ]),
  challenge_complaint: new Set([
    'objection_challenge',
    'correction_clarification',
    'interruption_restart',
    'time_limit',
    'approval_record'
  ]),
  demand_management: new Set([
    'correction_clarification',
    'time_limit',
    'approval_record'
  ])
};

function isAllowedMinedScenario(stage, issue) {
  return ALLOWED_STAGE_ISSUES[stage.key]?.has(issue.key) || false;
}

function buildMinedScenarioPages(regulation, clauses, lawPage) {
  const candidates = [];

  for (const stage of STAGE_DEFS) {
    for (const issue of ISSUE_DEFS) {
      if (!isAllowedMinedScenario(stage, issue)) continue;
      if (shouldSkipMinedScenario(stage, issue)) continue;

      const matched = clauses
        .map(clause => {
          const text = `${clause.title || ''}\n${clause.fullText || clause.content || ''}`;
          const stageHits = countPatternMatches(text, stage.terms);
          const issueHits = countPatternMatches(text, issue.terms);
          return { clause, stageHits, issueHits, score: stageHits * 2 + issueHits * 3 };
        })
        .filter(item => item.stageHits > 0 && item.issueHits > 0)
        .sort((a, b) => b.score - a.score);

      if (matched.length < 2) continue;

      const score = matched.reduce((sum, item) => sum + item.score, 0);
      candidates.push({ stage, issue, matched, score });
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(candidate => {
      const { stage, issue, matched } = candidate;
      const title = `${regulation.title}：${stage.label} - ${issue.label}`;
      const content = `# ${stage.label} - ${issue.label}

## 场景来源
本页由系统从法规条款中主动分析生成：同一组条款同时命中了“${stage.label}”和“${issue.label}”相关信号，可作为问答检索时的场景入口。

## 适用场景
用户问题涉及${stage.label}，并出现${issue.label}。

## 处理要点
${scenarioHandlingNotes(stage, issue).map((note, index) => `${index + 1}. ${note}`).join('\n')}

## 相关条款
${matched.slice(0, 10).map(({ clause }) => `- ${regulation.title} 第${clause.clauseNumber || '-'}条：${normalizeInline(clause.fullText || clause.content).slice(0, 220)}`).join('\n')}`;

      return toPage({
        sourceRegulationId: regulation.id,
        slug: makeSlug('scenario-mined', regulation.id, stage.key, issue.key),
        title,
        pageType: 'scenario',
        summary: `系统从法规条款中识别出的办理场景：${stage.label}出现${issue.label}时，应先分流问题性质、核对法定条件并形成可追溯处理记录。`,
        content,
        keywords: [
          ...stage.keywords,
          ...issue.keywords,
          stage.label,
          issue.label,
          '主动生成场景'
        ],
        sourceRefs: matched.slice(0, 10).map(({ clause }) => ({
          regulationId: regulation.id,
          clauseId: clause.id,
          clauseNumber: clause.clauseNumber,
          sourceTitle: regulation.title,
          role: 'mined_scenario_basis'
        })),
        outLinks: [lawPage.slug]
      });
    });
}

function buildScenarioPages(regulation, clauses, lawPage) {
  const pages = [];
  const expertHealth = findClauses(clauses, text =>
    /评标委员会成员缺席|健康等特殊原因|无法及时补足|重新组建评标委员会|停止评标/.test(text)
  );
  if (expertHealth.length) {
    const content = `# 评审/评标过程中专家身体不适或无法继续履职

## 适用场景
评审或评标过程中，专家身体不适、缺席、回避、离场或其他健康原因导致评标委员会组成不符合规定，评审无法正常继续。

## 处理路径
1. 先暂停相关评审活动，记录现场情况和已完成评审进度。
2. 判断专家是否还能继续独立、客观履职。
3. 可以依法补足评标委员会成员的，补足后继续评标；被更换成员已作出的评标意见无效。
4. 无法及时补足的，停止评标活动，封存投标文件和开标、评标资料，依法重新组建评标委员会进行评标。
5. 如果本单位、交易平台或采购文件有更细操作要求，在不低于国家规定的前提下同步执行。

## 主要依据
${expertHealth.map(clause => `- ${regulation.title} 第${clause.clauseNumber || '-'}条：${normalizeInline(clause.fullText || clause.content).slice(0, 220)}`).join('\n')}`;

    pages.push(toPage({
      sourceRegulationId: regulation.id,
      slug: makeSlug('scenario', 'review-expert-health-interruption', regulation.id),
      title: '评审/评标过程中专家身体不适或无法继续履职',
      pageType: 'scenario',
      summary: '评审/评标途中专家身体不适导致评标委员会组成不符合规定时，依法补足后继续；无法及时补足的，停止评标、封存资料并重新组建评标委员会。',
      content,
      keywords: ['评审途中', '评标中', '专家身体不适', '健康等特殊原因', '补足评标委员会', '停止评标', '重新组建评标委员会'],
      sourceRefs: expertHealth.map(clause => ({
        regulationId: regulation.id,
        clauseId: clause.id,
        clauseNumber: clause.clauseNumber,
        sourceTitle: regulation.title,
        role: 'scenario_basis'
      })),
      outLinks: [lawPage.slug]
    }));
  }

  const procurementMethod = findClauses(clauses, text =>
    /公开招标|邀请招标|竞争性谈判|单一来源|询价|竞争性磋商|非招标采购方式|采购方式/.test(text)
  );
  if (procurementMethod.length >= 2 && /政府采购法|实施条例|非招标|货物和服务招标/.test(regulation.title)) {
    const content = `# 采购方式判断

## 适用场景
用户询问某项货物、服务或工程采购“应该怎么弄”“走什么方式”“是否公开招标”等问题。

## 判断维度
1. 采购对象性质：货物、服务、工程、信息化或特殊采购。
2. 预算金额及本级采购限额、公开招标数额标准。
3. 是否属于集中采购目录、框架协议、电子卖场或协议供货。
4. 是否存在紧急、涉密、进口、单一来源等特殊情形。

## 相关条款
${procurementMethod.slice(0, 12).map(clause => `- ${regulation.title} 第${clause.clauseNumber || '-'}条：${normalizeInline(clause.fullText || clause.content).slice(0, 180)}`).join('\n')}`;
    pages.push(toPage({
      sourceRegulationId: regulation.id,
      slug: makeSlug('topic', 'procurement-method', regulation.id),
      title: `${regulation.title}：采购方式判断`,
      pageType: 'topic',
      summary: '采购方式通常需要结合采购对象、金额、集中采购目录、公开招标数额标准和特殊情形综合判断。',
      content,
      keywords: ['采购方式', '公开招标', '竞争性谈判', '询价', '单一来源', '集中采购目录', '公开招标数额标准'],
      sourceRefs: procurementMethod.slice(0, 12).map(clause => ({
        regulationId: regulation.id,
        clauseId: clause.id,
        clauseNumber: clause.clauseNumber,
        sourceTitle: regulation.title,
        role: 'topic_basis'
      })),
      outLinks: [lawPage.slug]
    }));
  }

  const urgent = findClauses(clauses, text =>
    /紧急|不可预见|不能满足用户紧急需要|发生了不可预见的紧急情况|应急/.test(text)
  );
  if (urgent.length) {
    const content = `# 紧急或应急采购相关规定

## 适用场景
用户询问应急采购、紧急采购，或因不可预见紧急情况需要调整采购程序的问题。

## 注意
不能把一般时间紧、计划不周等情形直接等同于应急采购。应结合条款规定、本单位内控制度和审批记录判断。

## 相关条款
${urgent.map(clause => `- ${regulation.title} 第${clause.clauseNumber || '-'}条：${normalizeInline(clause.fullText || clause.content).slice(0, 220)}`).join('\n')}`;
    pages.push(toPage({
      sourceRegulationId: regulation.id,
      slug: makeSlug('topic', 'urgent-procurement', regulation.id),
      title: `${regulation.title}：紧急或应急采购`,
      pageType: 'topic',
      summary: '紧急或应急采购需要有不可预见、不能按正常采购程序满足需要等事实基础，并履行相应审批、记录和留痕要求。',
      content,
      keywords: ['应急采购', '紧急采购', '不可预见', '紧急情况', '审批记录'],
      sourceRefs: urgent.map(clause => ({
        regulationId: regulation.id,
        clauseId: clause.id,
        clauseNumber: clause.clauseNumber,
        sourceTitle: regulation.title,
        role: 'topic_basis'
      })),
      outLinks: [lawPage.slug]
    }));
  }

  const canBuildAwardIssueScenario = /质疑和投诉|货物和服务招标投标|非招标采购方式|政府采购法|招标投标法实施条例|信息发布/.test(regulation.title);
  const resultNoticeClauses = canBuildAwardIssueScenario ? findClauses(clauses, text =>
    /中标结果公告|中标公告期限|中标通知书|不得违法改变中标结果|成交结果公告/.test(text)
  ) : [];
  const challengeClauses = canBuildAwardIssueScenario ? findClauses(clauses, text =>
    /质疑函|提出质疑|中标、成交结果|中标成交结果|知道或者应知其权益受到损害|七个工作日|7个工作日/.test(text)
  ) : [];
  const singleSourceObjectionClauses = canBuildAwardIssueScenario ? findClauses(clauses, text =>
    /单一来源采购方式公示|公示有异议|书面意见反馈|补充论证|异议成立|异议不成立/.test(text)
  ) : [];
  const awardIssueClauses = [
    ...resultNoticeClauses,
    ...challengeClauses,
    ...singleSourceObjectionClauses
  ];

  if (awardIssueClauses.length) {
    const isSingleSourceOnly = singleSourceObjectionClauses.length && !resultNoticeClauses.length && !challengeClauses.length;
    const title = isSingleSourceOnly
      ? `${regulation.title}：单一来源采购方式公示异议处理`
      : `${regulation.title}：中标/成交结果公告期异议质疑处理`;
    const content = `# ${isSingleSourceOnly ? '单一来源采购方式公示异议处理' : '中标/成交结果公告期收到举报、异议或质疑'}

## 适用场景
${isSingleSourceOnly
    ? '采购人拟采用单一来源采购方式并进行公示，公示期内供应商、单位或个人提出异议、反馈问题。'
    : '中标或成交结果公告、候选人公示、结果确认前后，有供应商或其他主体举报、反馈问题、提出异议、质疑或投诉线索。'}

## 处理路径
1. 先区分来件性质：供应商主张自身权益受损的，通常按质疑、投诉流程办理；社会举报或一般线索，应登记核实并按监管或内控渠道处理。
2. 属于中标/成交结果质疑的，重点核对质疑主体、期限、书面质疑函、接收方式和答复职责。
3. 属于单一来源采购方式公示异议的，按公示异议、补充论证、异议成立或不成立后的处理规则办理。
4. 在问题没有查清或程序没有完成前，不宜仅凭举报直接改变中标/成交结果；确需改变的，应有明确事实、程序和法定依据。
5. 全过程留痕：收到时间、提出人身份、问题内容、核实过程、处理决定、告知或报送情况。

## 相关条款
${awardIssueClauses.slice(0, 12).map(clause => `- ${regulation.title} 第${clause.clauseNumber || '-'}条：${normalizeInline(clause.fullText || clause.content).slice(0, 220)}`).join('\n')}`;

    pages.push(toPage({
      sourceRegulationId: regulation.id,
      slug: makeSlug('scenario', isSingleSourceOnly ? 'single-source-publicity-objection' : 'award-notice-objection-challenge', regulation.id),
      title,
      pageType: 'scenario',
      summary: isSingleSourceOnly
        ? '单一来源采购方式公示期收到异议时，应接收书面意见，公示期满后组织补充论证，并按异议是否成立分别处理。'
        : '中标/成交结果公告或公示期间收到举报、异议、质疑时，应先区分质疑、投诉、举报线索和单一来源公示异议，再按对应程序登记、核实、答复或报送。',
      content,
      keywords: [
        '中标公示期',
        '中标结果公告',
        '成交结果公告',
        '举报反馈问题',
        '异议',
        '质疑',
        '投诉',
        '七个工作日',
        '单一来源公示异议',
        '补充论证'
      ],
      sourceRefs: awardIssueClauses.slice(0, 12).map(clause => ({
        regulationId: regulation.id,
        clauseId: clause.id,
        clauseNumber: clause.clauseNumber,
        sourceTitle: regulation.title,
        role: 'scenario_basis'
      })),
      outLinks: [lawPage.slug]
    }));
  }

  pages.push(...buildMinedScenarioPages(regulation, clauses, lawPage));

  return pages;
}

async function insertPage(conn, page) {
  await conn.execute(
    `INSERT INTO policy_wiki_pages
       (id, source_regulation_id, slug, title, page_type, summary, content,
        keywords, keywords_text, source_refs, out_links, in_links, status, char_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)
     ON DUPLICATE KEY UPDATE
       title = VALUES(title),
       page_type = VALUES(page_type),
       summary = VALUES(summary),
       content = VALUES(content),
       keywords = VALUES(keywords),
       keywords_text = VALUES(keywords_text),
       source_refs = VALUES(source_refs),
       out_links = VALUES(out_links),
       status = 'published',
       char_count = VALUES(char_count),
       updated_at = CURRENT_TIMESTAMP`,
    [
      page.id,
      page.sourceRegulationId,
      page.slug,
      page.title,
      page.pageType,
      page.summary,
      page.content,
      safeJson(page.keywords),
      page.keywordsText,
      safeJson(page.sourceRefs),
      safeJson(page.outLinks),
      safeJson([]),
      page.charCount
    ]
  );

  await conn.execute('DELETE FROM policy_wiki_page_sources WHERE page_id = ?', [page.id]);
  for (const ref of page.sourceRefs || []) {
    await conn.execute(
      `INSERT INTO policy_wiki_page_sources
         (id, page_id, regulation_id, clause_id, clause_number, source_title, evidence_role)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        page.id,
        ref.regulationId || page.sourceRegulationId,
        ref.clauseId || null,
        ref.clauseNumber || null,
        ref.sourceTitle || page.title,
        ref.role || 'source'
      ]
    );
  }
}

async function rebuildRelations(conn, pages) {
  const pageBySlug = new Map(pages.map(page => [page.slug, page]));
  await conn.execute(
    `DELETE FROM policy_wiki_relations
     WHERE from_page_id IN (${pages.map(() => '?').join(',')})`,
    pages.map(page => page.id)
  );
  for (const page of pages) {
    for (const slug of page.outLinks || []) {
      const target = pageBySlug.get(slug);
      if (!target) continue;
      await conn.execute(
        `INSERT INTO policy_wiki_relations
           (id, from_page_id, to_page_id, relation_type, confidence)
         VALUES (?, ?, ?, 'related_to', 0.8)
         ON DUPLICATE KEY UPDATE confidence = VALUES(confidence)`,
        [randomUUID(), page.id, target.id]
      );
    }
  }
}

export async function ensurePolicyWikiTables(poolOrConn) {
  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS policy_wiki_pages (
      id VARCHAR(36) PRIMARY KEY,
      source_regulation_id VARCHAR(36),
      slug VARCHAR(160) NOT NULL UNIQUE,
      title VARCHAR(500) NOT NULL,
      page_type VARCHAR(50) NOT NULL,
      summary TEXT,
      content LONGTEXT NOT NULL,
      keywords JSON DEFAULT NULL,
      keywords_text VARCHAR(1000),
      source_refs JSON DEFAULT NULL,
      out_links JSON DEFAULT NULL,
      in_links JSON DEFAULT NULL,
      status VARCHAR(30) DEFAULT 'published',
      char_count INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_source_regulation (source_regulation_id),
      INDEX idx_page_type (page_type),
      INDEX idx_status (status),
      FULLTEXT INDEX ft_policy_wiki_pages (title, summary, content, keywords_text)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS policy_wiki_page_sources (
      id VARCHAR(36) PRIMARY KEY,
      page_id VARCHAR(36) NOT NULL,
      regulation_id VARCHAR(36),
      clause_id VARCHAR(36),
      clause_number VARCHAR(50),
      source_title VARCHAR(500),
      evidence_role VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_page (page_id),
      INDEX idx_regulation (regulation_id),
      INDEX idx_clause (clause_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS policy_wiki_relations (
      id VARCHAR(36) PRIMARY KEY,
      from_page_id VARCHAR(36) NOT NULL,
      to_page_id VARCHAR(36) NOT NULL,
      relation_type VARCHAR(50) NOT NULL,
      confidence DECIMAL(5,4) DEFAULT 0.8000,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_relation (from_page_id, to_page_id, relation_type),
      INDEX idx_from (from_page_id),
      INDEX idx_to (to_page_id),
      INDEX idx_type (relation_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

export async function rebuildPolicyWikiForRegulation(conn, regulation, clauses = []) {
  await ensurePolicyWikiTables(conn);

  const normalizedRegulation = {
    ...regulation,
    content: normalizeText(regulation.content || '')
  };

  if (!clauses.length) {
    const [rows] = await conn.execute(
      `SELECT id, title, content, clause_number AS clauseNumber, chapter
       FROM regulations
       WHERE parent_regulation_id = ? AND is_clause = TRUE AND status = 'active'
       ORDER BY CAST(clause_number AS UNSIGNED), clause_number`,
      [regulation.id]
    );
    clauses = rows.map(row => ({
      id: row.id,
      title: row.title,
      content: row.content,
      fullText: row.content,
      clauseNumber: row.clauseNumber,
      chapter: row.chapter
    }));
  }

  await conn.execute('DELETE FROM policy_wiki_page_sources WHERE page_id IN (SELECT id FROM policy_wiki_pages WHERE source_regulation_id = ?)', [regulation.id]);
  await conn.execute('DELETE FROM policy_wiki_relations WHERE from_page_id IN (SELECT id FROM policy_wiki_pages WHERE source_regulation_id = ?)', [regulation.id]);
  await conn.execute('DELETE FROM policy_wiki_pages WHERE source_regulation_id = ?', [regulation.id]);

  const lawPage = buildLawSummaryPage(normalizedRegulation, clauses);
  const pages = [
    lawPage,
    ...buildChapterPages(normalizedRegulation, clauses, lawPage),
    ...buildArticlePages(normalizedRegulation, clauses, lawPage),
    ...buildScenarioPages(normalizedRegulation, clauses, lawPage)
  ];

  for (const page of pages) {
    await insertPage(conn, page);
  }
  await rebuildRelations(conn, pages);

  return {
    pages: pages.length,
    byType: pages.reduce((acc, page) => {
      acc[page.pageType] = (acc[page.pageType] || 0) + 1;
      return acc;
    }, {})
  };
}

export async function searchPolicyWikiPages(pool, query, options = {}) {
  await ensurePolicyWikiTables(pool);
  const limit = Math.max(1, Math.min(Number(options.limit) || 12, 50));
  const terms = extractKeywords(query).slice(0, 12);
  if (!terms.length) return [];

  const whereParams = [];
  const whereParts = terms.map(term => {
    const like = `%${escapeLike(term)}%`;
    whereParams.push(like, like, like, like);
    return `(title LIKE ? ESCAPE '\\\\' OR summary LIKE ? ESCAPE '\\\\' OR content LIKE ? ESCAPE '\\\\' OR keywords_text LIKE ? ESCAPE '\\\\')`;
  });

  const scoreParts = [];
  const scoreParams = [];
  for (const term of terms) {
    const like = `%${escapeLike(term)}%`;
    scoreParts.push(
      `(CASE WHEN title LIKE ? ESCAPE '\\\\' THEN 12 ELSE 0 END)`,
      `(CASE WHEN keywords_text LIKE ? ESCAPE '\\\\' THEN 10 ELSE 0 END)`,
      `(CASE WHEN summary LIKE ? ESCAPE '\\\\' THEN 5 ELSE 0 END)`,
      `(CASE WHEN content LIKE ? ESCAPE '\\\\' THEN 1 ELSE 0 END)`
    );
    scoreParams.push(like, like, like, like);
  }

  const route = options.route || '';
  const typeBoost = route === 'special_scenario'
    ? `CASE WHEN page_type = 'scenario' THEN 16 WHEN page_type = 'topic' THEN 6 ELSE 0 END`
    : route === 'method_decision'
      ? `CASE WHEN page_type IN ('topic','process') THEN 10 WHEN page_type = 'article_explain' THEN 2 ELSE 0 END`
      : `CASE WHEN page_type IN ('topic','scenario','process') THEN 6 ELSE 0 END`;

  const [rows] = await pool.execute(
    `SELECT id, source_regulation_id, slug, title, page_type, summary, content,
            keywords_text, source_refs, char_count,
            (${scoreParts.join(' + ')} + ${typeBoost}) AS keyword_score,
            MATCH(title, summary, content, keywords_text) AGAINST (? IN NATURAL LANGUAGE MODE) AS ft_score
     FROM policy_wiki_pages
     WHERE status = 'published'
       AND (${whereParts.join(' OR ')})
     ORDER BY keyword_score DESC, ft_score DESC, updated_at DESC
     LIMIT ${limit}`,
    [...scoreParams, query, ...whereParams]
  );

  return rows.map((row, index) => ({
    id: row.id,
    sourceRegulationId: row.source_regulation_id,
    slug: row.slug,
    title: row.title,
    pageType: row.page_type,
    summary: row.summary,
    content: row.content,
    keywordsText: row.keywords_text,
    sourceRefs: typeof row.source_refs === 'string' ? JSON.parse(row.source_refs || '[]') : (row.source_refs || []),
    charCount: row.char_count,
    score: Number(row.keyword_score || 0) + Number(row.ft_score || 0) || (limit - index) / limit,
    keywordScore: Number(row.keyword_score || 0),
    fulltextScore: Number(row.ft_score || 0),
    rank: index + 1,
    source: 'policy_wiki'
  }));
}

export default {
  ensurePolicyWikiTables,
  rebuildPolicyWikiForRegulation,
  searchPolicyWikiPages
};
