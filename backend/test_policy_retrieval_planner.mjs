import assert from 'node:assert/strict';
import { extractQuestionSlots } from './src/services/questionSlotExtractor.js';
import { evaluatePolicyRules } from './src/services/qaRuleEngine.js';
import { analyzePolicyIntent } from './src/services/policyIntentAnalyzer.js';
import { buildPolicyRetrievalPlan } from './src/services/policyRetrievalPlanner.js';

const question = '150万电脑采购怎么弄';
const slots = extractQuestionSlots(question);
const ruleResult = evaluatePolicyRules(question, slots);
const intentAnalysis = analyzePolicyIntent(question, slots, ruleResult);
const plan = buildPolicyRetrievalPlan(question, slots, ruleResult, intentAnalysis);

assert.equal(intentAnalysis.intent, 'procurement_method');
assert.ok(intentAnalysis.tags.includes('goods'));
assert.ok(intentAnalysis.tags.includes('computer'));
assert.ok(intentAnalysis.tags.includes('centralized_procurement_catalog'));
assert.ok(intentAnalysis.tags.includes('open_tender_threshold'));
assert.ok(plan.mustTags.includes('goods'));
assert.ok(plan.mustTags.includes('computer'));
assert.ok(plan.shouldTags.includes('centralized_procurement_catalog'));
assert.ok(plan.shouldTags.includes('open_tender_threshold'));
assert.ok(plan.searchQueries.some((query) => query.includes('集中采购目录')));
assert.ok(plan.searchQueries.some((query) => query.includes('公开招标数额标准')));

const engineeringQuestion = '150万整修营房采购怎么弄';
const engineeringSlots = extractQuestionSlots(engineeringQuestion);
const engineeringRule = evaluatePolicyRules(engineeringQuestion, engineeringSlots);
const engineeringIntent = analyzePolicyIntent(engineeringQuestion, engineeringSlots, engineeringRule);
const engineeringPlan = buildPolicyRetrievalPlan(engineeringQuestion, engineeringSlots, engineeringRule, engineeringIntent);

assert.equal(engineeringSlots.category, 'engineering');
assert.equal(engineeringSlots.procurementObject.objectType, 'renovation_repair_project');
assert.ok(engineeringIntent.tags.includes('engineering'));
assert.ok(engineeringPlan.mustTags.includes('engineering'));
assert.ok(engineeringPlan.excludeTags.includes('goods'));
assert.ok(engineeringPlan.searchQueries.some((query) => query.includes('工程')));
assert.equal(engineeringPlan.mustTags.includes('computer'), false);

const greenQuestion = '我想搞营区绿化，15万预算，应该怎么弄？';
const greenSlots = extractQuestionSlots(greenQuestion);
const greenRule = evaluatePolicyRules(greenQuestion, greenSlots);
const greenIntent = analyzePolicyIntent(greenQuestion, greenSlots, greenRule);
const greenPlan = buildPolicyRetrievalPlan(greenQuestion, greenSlots, greenRule, greenIntent);

assert.equal(greenSlots.procurementObject.objectType, 'ambiguous_green_project');
assert.equal(greenRule.decisionType, 'ambiguous_procurement_object');
assert.ok(greenIntent.tags.includes('services'));
assert.ok(greenIntent.tags.includes('engineering'));
assert.ok(greenPlan.searchQueries.some((query) => query.includes('绿化')));
assert.ok(greenPlan.missingFields.some((field) => field.includes('绿化事项')));

const awardIssueQuestion = '如果在中标公示期，有人举报反馈问题，怎么处理？';
const awardIssueSlots = extractQuestionSlots(awardIssueQuestion);
awardIssueSlots.questionRoute = {
  route: 'special_scenario',
  domainRelevance: 'procurement_related',
  clarificationNeeded: false
};
const awardIssueRule = evaluatePolicyRules(awardIssueQuestion, awardIssueSlots);
const awardIssueIntent = analyzePolicyIntent(awardIssueQuestion, awardIssueSlots, awardIssueRule);
const awardIssuePlan = buildPolicyRetrievalPlan(awardIssueQuestion, awardIssueSlots, awardIssueRule, awardIssueIntent);

assert.equal(awardIssueIntent.intent, 'risk_check');
assert.ok(awardIssuePlan.searchQueries.some((query) => query.includes('中标结果公告') || query.includes('成交结果公告')));
assert.ok(awardIssuePlan.searchQueries.some((query) => query.includes('质疑') || query.includes('投诉')));

const guidedComputerQuestion = '我想判断采购方式；采购对象属于货物或设备；北京地区；未纳入集中采购目录；暂不清楚本级公开招标数额标准；无应急、涉密、进口、单一来源等特殊情形；我想买一批电脑，150万左右，应该如何采购？';
const guidedComputerSlots = extractQuestionSlots(guidedComputerQuestion);
const guidedComputerRule = evaluatePolicyRules(guidedComputerQuestion, guidedComputerSlots);
const guidedComputerIntent = analyzePolicyIntent(guidedComputerQuestion, guidedComputerSlots, guidedComputerRule);
const guidedComputerPlan = buildPolicyRetrievalPlan(guidedComputerQuestion, guidedComputerSlots, guidedComputerRule, guidedComputerIntent);

assert.equal(guidedComputerSlots.flags.urgent, false);
assert.equal(guidedComputerSlots.flags.singleSource, false);
assert.equal(guidedComputerSlots.flags.imported, false);
assert.equal(guidedComputerSlots.flags.confidential, false);
assert.equal(guidedComputerIntent.tags.includes('single_source'), false);
assert.equal(guidedComputerIntent.tags.includes('imported'), false);
assert.equal(guidedComputerIntent.tags.includes('confidential'), false);
assert.equal(guidedComputerIntent.tags.includes('urgent'), false);
assert.ok(guidedComputerPlan.mustTags.includes('goods'));
assert.ok(guidedComputerPlan.mustTags.includes('computer'));

console.log('policyRetrievalPlanner smoke tests passed');
