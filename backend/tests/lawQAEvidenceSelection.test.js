import { __testables } from '../src/services/lawQAAgent.js';

const makeResult = (id, text, metadata = {}, score = 10, hybridScore = 0) => ({
  score,
  hybridScore,
  doc: {
    id,
    text,
    metadata: {
      title: metadata.title || '法规汇编docx版',
      parentTitle: metadata.parentTitle || '法规汇编docx版',
      clauseNumber: metadata.clauseNumber || '',
      retrievalSource: metadata.retrievalSource || 'regulation_clause',
      ...metadata
    }
  },
  retrievalSource: metadata.retrievalSource,
  retrievalSources: metadata.retrievalSources || []
});

describe('law QA evidence selection', () => {
  test('structured internal threshold evidence outranks generic high-score BM25 clauses', () => {
    const results = [
      makeResult('generic', '采购人、采购代理机构采购货物、工程和服务，可以采用竞争性谈判、单一来源采购方式。', { clauseNumber: '3' }, 259),
      makeResult(
        'internal-threshold',
        '金额达到100万元的物资、服务采购项目，按照通专类别分别提报至某某单位组织实施。',
        {
          title: '经费限额和提报规则',
          clauseNumber: '内部限额',
          retrievalSource: 'policy_wiki',
          retrievalSources: ['policy_wiki', 'knowledge_chunks']
        },
        18,
        0.03
      )
    ];

    const ranked = __testables.rerankWithPolicySignals(results, {
      questionRoute: { route: 'method_decision' },
      retrievalPlan: {
        searchQueries: ['采购方式', '公开招标数额标准', '分散采购限额标准']
      }
    });

    expect(ranked[0].doc.id).toBe('internal-threshold');
  });

  test('deterministic method answer cites threshold evidence when LLM stream falls back', () => {
    const results = [
      makeResult(
        'internal-threshold',
        '金额达到100万元的物资、服务采购项目，按照通专类别分别提报至某某单位组织实施。',
        {
          title: '经费限额和提报规则',
          clauseNumber: '内部限额',
          retrievalSource: 'policy_wiki'
        },
        18,
        0.03
      )
    ];

    const answer = __testables.generateMethodDecisionAnswer('我想买一批电脑，预算150万左右，应该怎么弄？', {
      slots: {
        amount: { raw: '150万', valueYuan: 1500000 },
        procurementObject: { objectName: '电脑/计算机设备' }
      },
      ruleResult: { riskWarnings: [] }
    }, results);

    expect(answer).toContain('知识库已命中');
    expect(answer).toContain('金额达到100万元');
    expect(answer).toContain('150万元');
    expect(answer).not.toContain('知识库也没有足够信息直接锁定');
  });
});
