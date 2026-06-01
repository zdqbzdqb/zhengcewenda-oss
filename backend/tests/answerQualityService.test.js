import {
  buildAnswerValidationPrompt,
  buildEvidencePack,
  buildRerankPrompt,
  parseRerankJson,
  parseValidationJson
} from '../src/services/answerQualityService.js';

const makeResult = (id, text, metadata = {}, score = 10) => ({
  score,
  doc: {
    id,
    text,
    metadata: {
      title: metadata.title || '内部采购管理规定',
      parentTitle: metadata.parentTitle || '',
      clauseNumber: metadata.clauseNumber || '1',
      retrievalSource: metadata.retrievalSource || 'regulation_clause',
      ...metadata
    }
  }
});

describe('answer quality service', () => {
  test('parses strict or fenced LLM rerank JSON', () => {
    const parsed = parseRerankJson('```json\n{"ranked":[{"index":2,"score":91,"reason":"直接命中"},{"index":1,"score":55}]}\n```', 3);

    expect(parsed).toEqual([
      { index: 2, score: 91, reason: '直接命中' },
      { index: 1, score: 55, reason: '' }
    ]);
  });

  test('builds evidence pack with direct evidence first and weak evidence separated', () => {
    const results = [
      makeResult('a', '价格虚高问题处理。认定价格虚高且应予追缴款项的，应依规追缴并调查核实。', { clauseNumber: '十一' }, 88),
      makeResult('b', '政府采购应当遵循公开透明、公平竞争、公正和诚实信用原则。', { title: '政府采购法', clauseNumber: '3' }, 20)
    ];

    const pack = buildEvidencePack('价格虚高问题处理应该怎么办', results, { questionRoute: { route: 'policy_lookup' } });

    expect(pack.hasDirectEvidence).toBe(true);
    expect(pack.direct).toHaveLength(1);
    expect(pack.direct[0].id).toBe('a');
    expect(pack.supporting.length + pack.weak.length).toBeGreaterThanOrEqual(1);
    expect(pack.notes.join(' ')).toContain('直接证据');
  });

  test('builds compact rerank prompt with indexed candidates', () => {
    const prompt = buildRerankPrompt('评审途中专家身体不适怎么办', [
      makeResult('a', '评标委员会成员因健康等特殊原因不能继续评标的，应当依法补足后继续评标。'),
      makeResult('b', '采购人应当按照预算执行采购。')
    ]);

    expect(prompt).toContain('"index":1');
    expect(prompt).toContain('"index":2');
    expect(prompt).toContain('strict JSON');
  });

  test('parses validation JSON and keeps revised answer', () => {
    const parsed = parseValidationJson('{"ok":false,"issues":["遗漏用户事实"],"revisedAnswer":"【初步判断】已修订\\n【还需确认】无\\n【适用依据】依据A\\n【办理建议】办理\\n【风险提示】风险"}');

    expect(parsed.ok).toBe(false);
    expect(parsed.issues).toEqual(['遗漏用户事实']);
    expect(parsed.revisedAnswer).toContain('【初步判断】');
  });

  test('answer validation prompt asks the model to check evidence support', () => {
    const pack = buildEvidencePack('电脑采购方式', [
      makeResult('a', '达到公开招标数额标准的，应当采用公开招标方式。')
    ], {});

    const prompt = buildAnswerValidationPrompt('电脑采购方式', '【初步判断】应公开招标', pack);

    expect(prompt).toContain('unsupported');
    expect(prompt).toContain('revisedAnswer');
    expect(prompt).toContain('达到公开招标数额标准');
  });
});
