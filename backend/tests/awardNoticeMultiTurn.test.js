import { __testables } from '../src/services/lawQAAgent.js';

const makeResult = (id, text, title = '法规汇编docx版', clauseNumber = '1') => ({
  score: 10,
  doc: {
    id,
    text,
    metadata: {
      title,
      parentTitle: title,
      clauseNumber,
      retrievalSource: 'policy_wiki'
    }
  }
});

describe('award notice multi-turn answer', () => {
  test('uses supplier clarification instead of asking identity again', () => {
    const answer = __testables.generateAwardNoticeIssueAnswer(
      '如果在中标公示期间有人提出质疑应该怎么办？。用户补充：是参与采购活动的供应商',
      [
        makeResult('challenge', '供应商认为采购文件、采购过程和中标、成交结果使自己的权益受到损害的，可以在知道或者应知其权益受到损害之日起七个工作日内，以书面形式提出质疑。', '政府采购质疑和投诉办法_94号', '10')
      ]
    );

    expect(answer).toContain('你已补充提出人是参与采购活动的供应商');
    expect(answer).toContain('优先按“供应商质疑”路径处理');
    expect(answer).not.toContain('反馈人身份：是参与采购活动的供应商，还是其他单位');
  });
});
