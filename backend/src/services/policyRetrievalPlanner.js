import { analyzePolicyIntent, INTENTS, TAGS } from './policyIntentAnalyzer.js';

const INTENT_SHOULD_TAGS = Object.freeze({
  [INTENTS.PROCUREMENT_METHOD]: [
    TAGS.CENTRALIZED_CATALOG,
    TAGS.OPEN_TENDER_THRESHOLD,
    TAGS.DISTRIBUTED_PROCUREMENT_LIMIT,
    TAGS.OPEN_TENDER
  ],
  [INTENTS.CATALOG_CHECK]: [
    TAGS.CENTRALIZED_CATALOG,
    TAGS.FRAMEWORK_AGREEMENT,
    TAGS.AGREEMENT_SUPPLY,
    TAGS.ELECTRONIC_MARKETPLACE
  ],
  [INTENTS.LEGAL_BASIS]: [TAGS.GOVERNMENT_PROCUREMENT, TAGS.PROCUREMENT_METHOD],
  [INTENTS.RISK_CHECK]: [TAGS.OPEN_TENDER_THRESHOLD, TAGS.OPEN_TENDER],
  [INTENTS.PROCESS_GUIDANCE]: [TAGS.PROCUREMENT_METHOD],
  [INTENTS.MATERIALS_GUIDANCE]: [TAGS.PROCUREMENT_METHOD]
});

const EXCLUDE_TAGS = Object.freeze({
  [TAGS.GOODS]: [TAGS.SERVICES, TAGS.ENGINEERING],
  [TAGS.SERVICES]: [TAGS.GOODS, TAGS.ENGINEERING],
  [TAGS.ENGINEERING]: [TAGS.GOODS, TAGS.SERVICES]
});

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

function normalizeIntentAnalysis(question, slots, ruleResult, intentAnalysis) {
  if (intentAnalysis && typeof intentAnalysis === 'object') return intentAnalysis;
  return analyzePolicyIntent(question, slots, ruleResult);
}

function buildMustTags(intentAnalysis) {
  const tags = [];
  add(tags, TAGS.GOVERNMENT_PROCUREMENT);

  if (intentAnalysis.intent === INTENTS.PROCUREMENT_METHOD) add(tags, TAGS.PROCUREMENT_METHOD);
  if (intentAnalysis.tags?.includes(TAGS.GOODS)) add(tags, TAGS.GOODS);
  if (intentAnalysis.tags?.includes(TAGS.COMPUTER)) add(tags, TAGS.COMPUTER);
  if (intentAnalysis.tags?.includes(TAGS.SERVICES)) add(tags, TAGS.SERVICES);
  if (intentAnalysis.tags?.includes(TAGS.ENGINEERING)) add(tags, TAGS.ENGINEERING);

  return unique(tags);
}

function buildShouldTags(intentAnalysis) {
  const tags = [];
  add(tags, intentAnalysis.tags);
  add(tags, INTENT_SHOULD_TAGS[intentAnalysis.intent]);

  if (intentAnalysis.tags?.includes(TAGS.COMPUTER)) {
    add(tags, [
      TAGS.CENTRALIZED_CATALOG,
      TAGS.OPEN_TENDER_THRESHOLD,
      TAGS.FRAMEWORK_AGREEMENT,
      TAGS.AGREEMENT_SUPPLY,
      TAGS.ELECTRONIC_MARKETPLACE
    ]);
  }

  return unique(tags);
}

function buildExcludeTags(mustTags) {
  const excluded = [];
  for (const tag of mustTags) {
    add(excluded, EXCLUDE_TAGS[tag]);
  }
  return unique(excluded.filter((tag) => !mustTags.includes(tag)));
}

function buildTrace(question, slots, ruleResult, intentAnalysis, mustTags, shouldTags) {
  return {
    question,
    intent: intentAnalysis.intent,
    confidence: intentAnalysis.confidence ?? null,
    slotIntent: slots?.intent || null,
    ruleDecisionType: ruleResult?.decisionType || null,
    ruleHits: asArray(ruleResult?.ruleHits),
    selectedMustTags: mustTags,
    selectedShouldTags: shouldTags,
    upstreamTrace: intentAnalysis.trace || null
  };
}

export function buildPolicyRetrievalPlan(question = '', slots = {}, ruleResult = {}, intentAnalysis = null) {
  const analysis = normalizeIntentAnalysis(question, slots, ruleResult, intentAnalysis);
  const mustTags = buildMustTags(analysis);
  const shouldTags = buildShouldTags(analysis).filter((tag) => !mustTags.includes(tag));
  const excludeTags = buildExcludeTags(mustTags);
  const searchQueries = unique([
    ...asArray(analysis.searchQueries),
    ...asArray(ruleResult?.searchAnchors)
  ]);
  const route = slots?.questionRoute?.route;
  const methodLikeRoute = ['method_decision', 'process_guidance'].includes(route);
  const missingFields = unique([
    ...asArray(analysis.missingFields),
    ...(methodLikeRoute ? asArray(slots?.missingFields) : []),
    ...(methodLikeRoute || ruleResult?.decisionType === 'ambiguous_procurement_object'
      ? asArray(ruleResult?.missingFields)
      : [])
  ]);

  return {
    mustTags,
    shouldTags,
    excludeTags,
    searchQueries,
    missingFields,
    trace: buildTrace(question, slots, ruleResult, analysis, mustTags, shouldTags)
  };
}

export default {
  buildPolicyRetrievalPlan
};
