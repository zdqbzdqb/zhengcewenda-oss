import { describe, expect, test } from '@jest/globals';
import {
  buildKnowledgeProbeRoute,
  shouldPromoteOffTopicFromKnowledgeProbe
} from '../src/services/lawQAAgent.js';

describe('off-topic knowledge probe', () => {
  test('promotes off-topic route when knowledge probe finds strong internal-policy evidence', () => {
    const probe = shouldPromoteOffTopicFromKnowledgeProbe([
      {
        score: 22,
        doc: {
          text: '\u4ef7\u683c\u865a\u9ad8\u95ee\u9898\u5904\u7406\u3002\u8ba4\u5b9a\u4ef7\u683c\u865a\u9ad8\u4e14\u5e94\u4e88\u8ffd\u7f34\u6b3e\u9879\u7684\uff0c\u7531\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8\u4f1a\u540c\u76f8\u5173\u90e8\u95e8\u8c03\u67e5\u6838\u5b9e\u3002',
          metadata: { title: '\u5185\u90e8\u91c7\u8d2d\u89c4\u5b9a' }
        }
      }
    ]);

    expect(probe.promote).toBe(true);
    expect(probe.route).toBe('risk_check');
  });

  test('keeps off-topic route when probe evidence is weak', () => {
    const probe = shouldPromoteOffTopicFromKnowledgeProbe([
      {
        score: 1,
        doc: {
          text: '\u4eca\u5929\u665a\u4e0a\u5403\u4ec0\u4e48',
          metadata: { title: '\u5176\u4ed6' }
        }
      }
    ]);

    expect(probe.promote).toBe(false);
  });

  test('builds a promoted policy lookup route with trace metadata', () => {
    const original = {
      domainRelevance: 'off_topic',
      route: 'off_topic',
      confidence: 0.9,
      keywords: [],
      trace: { domainMatches: [], routeMatches: [] }
    };

    const promoted = buildKnowledgeProbeRoute(original, {
      route: 'policy_lookup',
      confidence: 0.76,
      matchedTerms: ['\u4ef7\u683c\u865a\u9ad8'],
      topScore: 12
    });

    expect(promoted.domainRelevance).toBe('procurement_related');
    expect(promoted.route).toBe('policy_lookup');
    expect(promoted.trace.knowledgeProbe.promotedFrom).toBe('off_topic');
  });
});
