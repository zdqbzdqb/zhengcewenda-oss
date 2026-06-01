import { POLICY_TAGS, POLICY_TAG_BY_ID } from '../config/policyTaxonomy.js';

const FIELD_WEIGHTS = Object.freeze({
  title: 0.18,
  content: 0.12,
  category: 0.2,
  chapter: 0.14,
  regulationType: 0.16,
  internalLevel: 0.08
});

const SOURCE_LABELS = Object.freeze({
  alias: 'alias',
  keyword: 'keyword',
  field: 'field'
});

function asText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeText(value) {
  return asText(value).replace(/\s+/g, '').toLowerCase();
}

function toInputFields(input = {}) {
  return {
    title: asText(input.title),
    content: asText(input.content),
    category: asText(input.category),
    chapter: asText(input.chapter),
    regulationType: asText(input.regulationType),
    internalLevel: asText(input.internalLevel)
  };
}

function collectMatches(tag, fields) {
  const matches = [];
  const aliases = Array.isArray(tag.aliases) ? tag.aliases : [];
  const keywords = Array.isArray(tag.keywords) ? tag.keywords : [];
  const terms = [
    ...aliases.map(term => ({ term, source: SOURCE_LABELS.alias })),
    ...keywords.map(term => ({ term, source: SOURCE_LABELS.keyword }))
  ];

  for (const [field, value] of Object.entries(fields)) {
    const normalizedValue = normalizeText(value);
    if (!normalizedValue) continue;

    for (const item of terms) {
      const normalizedTerm = normalizeText(item.term);
      if (!normalizedTerm || !normalizedValue.includes(normalizedTerm)) continue;

      matches.push({
        field,
        term: item.term,
        source: field === 'content' ? item.source : SOURCE_LABELS.field,
        weight: FIELD_WEIGHTS[field] || 0.1
      });
    }
  }

  return matches;
}

function buildEvidence(matches) {
  const seen = new Set();
  return matches
    .map(match => ({
      field: match.field,
      keyword: match.term
    }))
    .filter(item => {
      const key = `${item.field}:${item.keyword}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 5);
}

function scoreMatches(matches) {
  const fieldBonus = new Set(matches.map(match => match.field)).size * 0.04;
  const rawScore = matches.reduce((sum, match) => sum + match.weight, 0) + fieldBonus;
  return Math.max(0.45, Math.min(0.98, Number(rawScore.toFixed(2))));
}

function dominantSource(matches) {
  if (matches.some(match => match.source === SOURCE_LABELS.field)) return SOURCE_LABELS.field;
  if (matches.some(match => match.source === SOURCE_LABELS.alias)) return SOURCE_LABELS.alias;
  return SOURCE_LABELS.keyword;
}

function uniqueTags(tags) {
  const byId = new Map();

  for (const tag of tags) {
    if (!tag || !tag.tagId) continue;
    const current = byId.get(tag.tagId);
    if (!current || Number(tag.confidence || 0) > Number(current.confidence || 0)) {
      byId.set(tag.tagId, tag);
    }
  }

  return [...byId.values()].sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    if (a.dimension !== b.dimension) return a.dimension.localeCompare(b.dimension);
    return a.tagId.localeCompare(b.tagId);
  });
}

export function normalizePolicyTags(tags = []) {
  if (!Array.isArray(tags)) return [];

  return uniqueTags(tags.map(tag => {
    const definition = POLICY_TAG_BY_ID[tag?.tagId];
    if (!definition) return null;

    return {
      tagId: definition.tagId,
      dimension: definition.dimension,
      label: definition.label,
      confidence: Math.max(0, Math.min(1, Number(tag.confidence || 0))),
      source: asText(tag.source) || SOURCE_LABELS.keyword,
      evidence: Array.isArray(tag.evidence) ? tag.evidence.slice(0, 5) : []
    };
  }).filter(Boolean));
}

export function tagPolicyClause(input = {}) {
  const fields = toInputFields(input);
  const tags = [];

  for (const definition of POLICY_TAGS) {
    const matches = collectMatches(definition, fields);
    if (matches.length === 0) continue;

    tags.push({
      tagId: definition.tagId,
      dimension: definition.dimension,
      label: definition.label,
      confidence: scoreMatches(matches),
      source: dominantSource(matches),
      evidence: buildEvidence(matches)
    });
  }

  return normalizePolicyTags(tags);
}

export default {
  tagPolicyClause,
  normalizePolicyTags
};
