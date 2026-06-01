import { describe, expect, test } from '@jest/globals';
import {
  buildClarifiedQuestion,
  clearConversationState,
  ensureSessionId,
  isClarificationResponse,
  saveOpenContextState
} from '../src/services/conversationState.js';

describe('open conversation context', () => {
  test('treats short field-like follow-up as continuation in simplified QA mode', () => {
    const sessionId = ensureSessionId();
    const state = saveOpenContextState(sessionId, {
      originalQuestion: '我想买一批电脑，150万预算，应该怎么弄？',
      effectiveQuestion: '我想买一批电脑，150万预算，应该怎么弄？'
    });

    const supplement = '北京地区，政府单位，不是集中采购目录';

    expect(isClarificationResponse(supplement, state)).toBe(true);
    expect(buildClarifiedQuestion(supplement, state)).toContain('用户补充');

    clearConversationState(sessionId);
  });

  test('does not merge obvious new policy question into previous context', () => {
    const sessionId = ensureSessionId();
    const state = saveOpenContextState(sessionId, {
      originalQuestion: '我想买一批电脑，150万预算，应该怎么弄？',
      effectiveQuestion: '我想买一批电脑，150万预算，应该怎么弄？'
    });

    expect(isClarificationResponse('评审途中专家身体不适怎么办？', state)).toBe(false);

    clearConversationState(sessionId);
  });

  test('does not merge explicit new procurement demand after a special-scenario answer', () => {
    const sessionId = ensureSessionId();
    const state = saveOpenContextState(sessionId, {
      originalQuestion: '如果在中标公示期间有人提出质疑应该怎么办？',
      effectiveQuestion: '如果在中标公示期间有人提出质疑应该怎么办？'
    });

    expect(isClarificationResponse('我还有个问题，我想整修厕所，50万预算，应该如何采购？', state)).toBe(false);

    clearConversationState(sessionId);
  });
});
