const DEFAULT_PREVIEW_LIMIT = 260;
const DEFAULT_EVIDENCE_LIMIT = 700;

const COMMON_TERMS = new Set([
  '如果', '怎么', '如何', '应该', '怎么办', '处理', '问题', '规定', '有关',
  '当前', '进行', '可以', '需要', '是否', '什么', '这个', '那个', '一批'
]);

function clamp(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.max(min, Math.min(max, number));
}

function compactText(text = '', limit = DEFAULT_PREVIEW_LIMIT) {
  const normalized = String(text).replace(/\s+/g, ' ').trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit)}...`;
}

function stripJsonFence(raw = '') {
  return String(raw)
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

function extractJsonObject(raw = '') {
  const stripped = stripJsonFence(raw);
  const first = stripped.indexOf('{');
  const last = stripped.lastIndexOf('}');
  if (first < 0 || last <= first) return stripped;
  return stripped.slice(first, last + 1);
}

function safeParseJson(raw = '') {
  try {
    return JSON.parse(extractJsonObject(raw));
  } catch {
    return null;
  }
}

export function parseRerankJson(raw = '', candidateCount = 0) {
  const parsed = safeParseJson(raw);
  if (!parsed || !Array.isArray(parsed.ranked)) return [];

  const seen = new Set();
  return parsed.ranked
    .map((item) => ({
      index: Number(item?.index),
      score: clamp(item?.score, 0, 100),
      reason: String(item?.reason || '').replace(/\s+/g, ' ').trim()
    }))
    .filter((item) => Number.isInteger(item.index) && item.index >= 1 && item.index <= candidateCount)
    .filter((item) => {
      if (seen.has(item.index)) return false;
      seen.add(item.index);
      return true;
    });
}

export function parseValidationJson(raw = '') {
  const parsed = safeParseJson(raw);
  if (!parsed || typeof parsed !== 'object') {
    return { ok: true, issues: [], revisedAnswer: '' };
  }

  return {
    ok: parsed.ok !== false,
    issues: Array.isArray(parsed.issues)
      ? parsed.issues.map((issue) => String(issue).trim()).filter(Boolean).slice(0, 8)
      : [],
    revisedAnswer: String(parsed.revisedAnswer || '').trim()
  };
}

function getMeta(result = {}) {
  return result.doc?.metadata || {};
}

function getTitle(result = {}) {
  const meta = getMeta(result);
  return meta.parentTitle || meta.title || '未知来源';
}

function getSourceType(result = {}) {
  const meta = getMeta(result);
  return meta.retrievalSource || meta.regulationType || 'regulation_clause';
}

function getCandidateScore(result = {}) {
  return Number(
    result.llmRerankScore ??
    result.policyRankScore ??
    result.hybridScore ??
    result.score ??
    0
  );
}

function extractQuestionTerms(question = '') {
  const text = String(question).replace(/[，。！？；：、,.!?;:\s]+/g, ' ').trim();
  const segments = text.split(/\s+/).filter(Boolean);
  const terms = new Set();

  for (const segment of segments) {
    if (/^[\d.]+万?$/.test(segment)) continue;
    if (segment.length >= 2 && !COMMON_TERMS.has(segment)) terms.add(segment);
    const chinese = segment.match(/[\u4e00-\u9fa5]{2,}/g) || [];
    for (const phrase of chinese) {
      if (phrase.length >= 4 && !COMMON_TERMS.has(phrase)) terms.add(phrase);
      for (let i = 0; i <= phrase.length - 2; i += 1) {
        const bi = phrase.slice(i, i + 2);
        if (!COMMON_TERMS.has(bi)) terms.add(bi);
      }
    }
  }

  return [...terms].slice(0, 40);
}

function scoreEvidence(question, result) {
  const text = `${getTitle(result)} ${result.doc?.text || ''}`;
  const terms = extractQuestionTerms(question);
  const matchedTerms = terms.filter((term) => text.includes(term));
  const sourceScore = getCandidateScore(result);
  const phrase = String(question).replace(/\s+/g, '').replace(/[，。！？；：、,.!?;:]/g, '');
  const phraseHit = phrase.length >= 6 && text.replace(/\s+/g, '').includes(phrase.slice(0, Math.min(phrase.length, 16)));
  const sourceType = getSourceType(result);
  const structuredBonus = /policy_wiki|knowledge_chunks|dense|graph/i.test(sourceType) ? 8 : 0;
  const total = Math.min(100, matchedTerms.length * 14 + Math.min(sourceScore, 60) * 0.45 + structuredBonus + (phraseHit ? 24 : 0));

  return {
    score: total,
    matchedTerms,
    phraseHit
  };
}

function toEvidenceItem(question, result, index) {
  const meta = getMeta(result);
  const scored = scoreEvidence(question, result);
  const sourceType = getSourceType(result);
  const clauseNumber = meta.clauseNumber || meta.clause_number || '';
  const title = getTitle(result);
  const ref = sourceType === 'policy_wiki'
    ? `${title}`
    : `${title}${clauseNumber ? ` 第${clauseNumber}条` : ''}`;

  return {
    id: String(result.doc?.id || index + 1),
    index: index + 1,
    title,
    ref,
    clauseNumber,
    sourceType,
    score: Number(scored.score.toFixed(1)),
    matchedTerms: scored.matchedTerms.slice(0, 8),
    reason: result.llmRerankReason || (scored.phraseHit ? '命中用户问题核心短语' : ''),
    excerpt: compactText(result.doc?.text || '', DEFAULT_EVIDENCE_LIMIT)
  };
}

export function buildEvidencePack(question, results = [], analysis = {}) {
  const items = Array.isArray(results)
    ? results.map((result, index) => toEvidenceItem(question, result, index))
    : [];

  const direct = [];
  const supporting = [];
  const weak = [];

  for (const item of items) {
    if (item.score >= 45 || item.matchedTerms.length >= 3) direct.push(item);
    else if (item.score >= 20 || item.matchedTerms.length >= 1) supporting.push(item);
    else weak.push(item);
  }

  const sourceTypes = [...new Set(items.map((item) => item.sourceType).filter(Boolean))];
  const notes = [];
  if (direct.length > 0) {
    notes.push(`已命中 ${direct.length} 条直接证据，应优先引用这些内容。`);
  } else if (supporting.length > 0) {
    notes.push('当前只有间接证据，回答时应说明知识库未命中直接条款。');
  } else {
    notes.push('当前证据很弱，回答应以继续核查或补充材料为主。');
  }

  if (analysis?.ruleResult?.missingFields?.length) {
    notes.push(`规则层仍提示需核对：${analysis.ruleResult.missingFields.slice(0, 4).join('、')}。`);
  }

  return {
    route: analysis?.questionRoute?.route || '',
    hasDirectEvidence: direct.length > 0,
    direct: direct.slice(0, 6),
    supporting: supporting.slice(0, 6),
    weak: weak.slice(0, 6),
    sourceTypes,
    notes
  };
}

function buildCandidateList(candidates = []) {
  return candidates.map((result, index) => {
    const meta = getMeta(result);
    return {
      index: index + 1,
      title: getTitle(result),
      clauseNumber: meta.clauseNumber || '',
      sourceType: getSourceType(result),
      score: Number(getCandidateScore(result).toFixed(2)),
      preview: compactText(result.doc?.text || '', 320)
    };
  });
}

export function buildRerankPrompt(query, candidates = [], analysis = {}) {
  return `You are a procurement policy evidence reranker. Return strict JSON only.

Task: rank evidence by how directly it answers the user question. Prefer exact internal-regulation matches, scenario/wiki pages, tables and clauses that mention the user's concrete issue. Do not invent laws.

User question:
${query}

Route: ${analysis?.questionRoute?.route || 'unknown'}

Candidates:
${JSON.stringify(buildCandidateList(candidates))}

Return strict JSON:
{"ranked":[{"index":1,"score":95,"reason":"directly answers the issue"}]}`;
}

function formatEvidenceForPrompt(pack = {}) {
  const render = (items = []) => items.map((item) => (
    `- ${item.ref} | score=${item.score} | terms=${item.matchedTerms.join('、') || '无'} | ${item.excerpt}`
  )).join('\n') || '- 无';

  return [
    `Direct evidence:\n${render(pack.direct)}`,
    `Supporting evidence:\n${render(pack.supporting)}`,
    `Weak evidence:\n${render(pack.weak)}`,
    `Notes:\n${(pack.notes || []).map((note) => `- ${note}`).join('\n') || '- 无'}`
  ].join('\n\n');
}

export function buildAnswerValidationPrompt(question, answer, evidencePack = {}) {
  return `You are an answer quality checker for an offline procurement-policy QA system. Return strict JSON only.

Check whether the answer is supported by the evidence. Mark ok=false if it includes unsupported conclusions, fabricates amounts, misses explicit user facts, cites evidence that is absent, over-asks for facts already provided, or gives a conclusion stronger than the evidence. If repair is simple, provide revisedAnswer in Chinese using these exact sections: 【初步判断】【还需确认】【适用依据】【办理建议】【风险提示】.

User question:
${question}

Evidence pack:
${formatEvidenceForPrompt(evidencePack)}

Answer to check:
${answer}

Return strict JSON:
{"ok":true,"issues":[],"revisedAnswer":""}`;
}

export function summarizeEvidencePackForPrompt(evidencePack = {}) {
  return formatEvidenceForPrompt(evidencePack);
}
