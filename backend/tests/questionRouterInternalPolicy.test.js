import { describe, expect, test } from '@jest/globals';
import { routeQuestion, ROUTES } from '../src/services/questionRouter.js';

describe('question router internal policy terms', () => {
  test('routes internal price-inflation handling to procurement-related risk check', () => {
    const route = routeQuestion('\u4ef7\u683c\u865a\u9ad8\u95ee\u9898\u5904\u7406\u5e94\u8be5\u600e\u4e48\u529e');

    expect(route.domainRelevance).toBe('procurement_related');
    expect(route.route).toBe(ROUTES.RISK_CHECK);
    expect(route.clarificationNeeded).toBe(false);
  });
});
