import assert from 'node:assert/strict';
import { evaluatePolicyRules } from './src/services/qaRuleEngine.js';
import { extractQuestionSlots } from './src/services/questionSlotExtractor.js';

const computer = evaluatePolicyRules('采购一批电脑，预算80万元，应该用什么采购方式？', {});
assert.equal(computer.applicable, true);
assert.equal(computer.decisionType, 'procurement_method');
assert.ok(computer.missingFields.includes('是否属于集中采购目录'));
assert.ok(computer.missingFields.includes('当地公开招标数额标准'));
assert.ok(computer.searchAnchors.includes('框架协议采购'));

const renovationQuestion = '整修营房预算150万元，应该用什么采购方式？';
const renovationSlots = extractQuestionSlots(renovationQuestion);
const renovation = evaluatePolicyRules(renovationQuestion, renovationSlots);
assert.equal(renovation.applicable, true);
assert.equal(renovation.decisionType, 'engineering_procurement_method');
assert.ok(renovation.ruleHits.includes('engineering-amount-procurement-method'));
assert.ok(renovation.searchAnchors.some(anchor => anchor.includes('工程')));
assert.ok(renovation.riskWarnings.some(warning => warning.includes('不能简单套用货物采购')));

const tender = evaluatePolicyRules('公开招标的适用条件和风险依据是什么？', {});
assert.equal(tender.applicable, true);
assert.ok(tender.ruleHits.includes('method-open-tender'));
assert.ok(tender.ruleHits.includes('intent-risk'));
assert.ok(tender.ruleHits.includes('intent-legal-basis'));

const singleSource = evaluatePolicyRules('只能找唯一供应商，能否采用单一来源？需要什么材料？', {});
assert.equal(singleSource.recommendedMethod, '单一来源采购');
assert.ok(singleSource.searchAnchors.some(anchor => anchor.includes('单一来源采购')));
assert.ok(singleSource.ruleHits.includes('intent-materials'));

const clarifiedComputerQuestion = '\u6211\u60f3\u4e70\u4e00\u6279\u7535\u8111\uff0c150\u4e07\u9884\u7b97\uff0c\u5e94\u8be5\u600e\u4e48\u5f04\uff1f\u3002\u7528\u6237\u8865\u5145\uff1a\u5317\u4eac\u5730\u533a\uff0c\u653f\u5e9c\u5355\u4f4d\uff0c\u4e0d\u662f\u96c6\u4e2d\u91c7\u8d2d\u76ee\u5f55';
const clarifiedComputerSlots = extractQuestionSlots(clarifiedComputerQuestion);
const clarifiedComputerRule = evaluatePolicyRules(clarifiedComputerQuestion, clarifiedComputerSlots);
assert.equal(clarifiedComputerRule.decisionType, 'procurement_method');
assert.equal(clarifiedComputerRule.missingFields.includes('\u662f\u5426\u5c5e\u4e8e\u96c6\u4e2d\u91c7\u8d2d\u76ee\u5f55'), false);
assert.equal(clarifiedComputerRule.missingFields.some(field => field.includes('\u7535\u8111/\u529e\u516c\u8bbe\u5907\u662f\u5426\u7eb3\u5165')), false);

const guidedComputerQuestion = '我想判断采购方式；采购对象属于货物或设备；北京地区；未纳入集中采购目录；暂不清楚本级公开招标数额标准；无应急、涉密、进口、单一来源等特殊情形；我想买一批电脑，150万左右，应该如何采购？';
const guidedComputerSlots = extractQuestionSlots(guidedComputerQuestion);
const guidedComputerRule = evaluatePolicyRules(guidedComputerQuestion, guidedComputerSlots);
assert.equal(guidedComputerRule.ruleHits.includes('method-single-source'), false);
assert.equal(guidedComputerRule.riskWarnings.some(warning => warning.includes('单一来源采购适用条件较严')), false);
assert.equal(guidedComputerRule.ruleHits.includes('computer-office-equipment-catalog-check'), true);

console.log('qaRuleEngine smoke tests passed');
