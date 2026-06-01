import assert from 'node:assert/strict';
import {
  buildClarifiedQuestion,
  clearConversationState,
  ensureSessionId,
  getConversationState,
  isClarificationResponse,
  saveClarificationState
} from './src/services/conversationState.js';

const sessionId = ensureSessionId();

saveClarificationState(sessionId, {
  originalQuestion: '我想采购一批电脑，预算150万元左右，应该怎么弄？',
  effectiveQuestion: '我想采购一批电脑，预算150万元左右，应该怎么弄？',
  missingFields: ['请补充适用地区、单位层级或是否属于特殊机构。', '是否属于集中采购目录'],
  clarificationQuestions: ['请补充适用地区、单位层级或是否属于特殊机构。']
});

const state = getConversationState(sessionId);
assert.equal(state.status, 'awaiting_clarification');
assert.equal(isClarificationResponse('北京市，没有纳入集中采购', state), true);
assert.equal(isClarificationResponse('市级单位，预算还是150万元', state), true);
assert.equal(isClarificationResponse('应急采购是怎么规定的？', state), false);
assert.equal(isClarificationResponse('工程采购怎么规定？', state), false);

const merged = buildClarifiedQuestion('北京市，没有纳入集中采购', state);
assert.ok(merged.includes('我想采购一批电脑'));
assert.ok(merged.includes('用户补充：北京市，没有纳入集中采购'));

clearConversationState(sessionId);
assert.equal(getConversationState(sessionId), null);

console.log('conversationState smoke tests passed');
