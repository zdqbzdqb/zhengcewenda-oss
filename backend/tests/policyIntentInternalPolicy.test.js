import { describe, expect, test } from '@jest/globals';
import { analyzePolicyIntent, INTENTS } from '../src/services/policyIntentAnalyzer.js';

describe('policy intent for internal policy handling terms', () => {
  test('expands internal price-inflation handling terms for retrieval', () => {
    const analysis = analyzePolicyIntent('\u4ef7\u683c\u865a\u9ad8\u95ee\u9898\u5904\u7406\u5e94\u8be5\u600e\u4e48\u529e', {
      questionRoute: { route: 'risk_check' }
    });

    expect(analysis.intent).toBe(INTENTS.RISK_CHECK);
    expect(analysis.searchQueries.join(' ')).toContain('\u4ef7\u683c\u865a\u9ad8');
    expect(analysis.searchQueries.join(' ')).toContain('\u8ffd\u7f34\u6b3e\u9879');
    expect(analysis.searchQueries.join(' ')).toContain('\u8c03\u67e5\u6838\u5b9e');
  });
});
