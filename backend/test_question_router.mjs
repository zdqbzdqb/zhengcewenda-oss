import assert from 'node:assert/strict';
import { extractQuestionSlots } from './src/services/questionSlotExtractor.js';
import { routeQuestion } from './src/services/questionRouter.js';

function route(question) {
  return routeQuestion(question, extractQuestionSlots(question));
}

const computerMethod = route('我想采购一批电脑，预算150万元左右，应该怎么弄？');
assert.equal(computerMethod.domainRelevance, 'procurement_related');
assert.equal(computerMethod.route, 'method_decision');
assert.equal(computerMethod.clarificationNeeded, true);

const greenProcess = route('我想搞营区绿化，15万预算，应该怎么弄？');
assert.equal(greenProcess.domainRelevance, 'maybe_related');
assert.equal(greenProcess.route, 'method_decision');
assert.ok(greenProcess.clarificationQuestions.some(q => q.includes('服务采购还是工程')));

const emergencyPolicy = route('应急采购是怎么规定的？');
assert.equal(emergencyPolicy.domainRelevance, 'procurement_related');
assert.equal(emergencyPolicy.route, 'policy_lookup');

const expertScenario = route('评标过程中专家身体不适怎么办？');
assert.equal(expertScenario.domainRelevance, 'procurement_related');
assert.equal(expertScenario.route, 'special_scenario');
assert.ok(expertScenario.keywords.some(keyword => keyword.includes('专家') || keyword.includes('评标')));

const awardIssueScenario = route('如果在中标公示期，有人举报反馈问题，怎么处理？');
assert.equal(awardIssueScenario.domainRelevance, 'procurement_related');
assert.equal(awardIssueScenario.route, 'special_scenario');
assert.equal(awardIssueScenario.clarificationNeeded, false);

const materials = route('单一来源采购需要准备哪些材料？');
assert.equal(materials.domainRelevance, 'procurement_related');
assert.equal(materials.route, 'materials');

const offTopic = route('今天晚上吃什么？');
assert.equal(offTopic.domainRelevance, 'off_topic');
assert.equal(offTopic.route, 'off_topic');
assert.equal(offTopic.clarificationNeeded, true);

const clarifiedComputer = route('\u6211\u60f3\u4e70\u4e00\u6279\u7535\u8111\uff0c150\u4e07\u9884\u7b97\uff0c\u5e94\u8be5\u600e\u4e48\u5f04\uff1f\u3002\u7528\u6237\u8865\u5145\uff1a\u5317\u4eac\u5730\u533a\uff0c\u653f\u5e9c\u5355\u4f4d\uff0c\u4e0d\u662f\u96c6\u4e2d\u91c7\u8d2d\u76ee\u5f55');
assert.equal(clarifiedComputer.domainRelevance, 'procurement_related');
assert.equal(clarifiedComputer.route, 'method_decision');
assert.equal(clarifiedComputer.clarificationNeeded, false);

console.log('questionRouter smoke tests passed');
