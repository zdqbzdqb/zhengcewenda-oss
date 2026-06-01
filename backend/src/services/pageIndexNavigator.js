import { getPool } from '../models/mysqlModel.js';

const DEFAULT_LIMIT = 12;
const DEFAULT_SCAN_LIMIT = 300;

const EMPTY_RESULT = {
  candidateDocIds: [],
  candidateParentIds: [],
  anchors: [],
  trace: [],
  candidates: []
};

const STOP_WORDS = new Set([
  '什么', '哪些', '如何', '怎么', '是否', '可以', '需要', '应该', '应当', '有关',
  '关于', '依据', '根据', '规定', '办法', '管理', '要求', '情况', '问题', '进行',
  '采购', '项目', '一个', '这个', '那个', '如果', '没有', '时候'
]);

function emptyResult(trace = [], anchors = []) {
  return { ...EMPTY_RESULT, anchors, trace };
}

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function addAnchor(anchorMap, value, source, weight = 1) {
  const text = asText(value);
  if (!text || text.length < 2) return;

  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized || STOP_WORDS.has(normalized)) return;

  const current = anchorMap.get(normalized);
  if (current) {
    current.weight = Math.max(current.weight, weight);
    if (!current.sources.includes(source)) current.sources.push(source);
    return;
  }

  anchorMap.set(normalized, { text: normalized, source, sources: [source], weight });
}

function collectAnchors(question, slots = {}, ruleResult = {}) {
  const anchorMap = new Map();

  const searchAnchors = Array.isArray(ruleResult?.searchAnchors)
    ? ruleResult.searchAnchors
    : Array.isArray(ruleResult?.anchors)
      ? ruleResult.anchors
      : [];

  for (const anchor of searchAnchors) {
    if (typeof anchor === 'string') {
      addAnchor(anchorMap, anchor, 'ruleResult.searchAnchors', 5);
    } else if (anchor && typeof anchor === 'object') {
      addAnchor(
        anchorMap,
        anchor.text || anchor.keyword || anchor.value || anchor.anchor,
        'ruleResult.searchAnchors',
        Number(anchor.weight) || 5
      );
    }
  }

  addAnchor(anchorMap, slots?.item, 'slots.item', 4);
  addAnchor(anchorMap, slots?.category, 'slots.category', 3);

  for (const key of ['method', 'scenario', 'subject', 'stage']) {
    addAnchor(anchorMap, slots?.[key], `slots.${key}`, 2);
  }

  const keywordMatches = asText(question).match(/[A-Za-z0-9_]{2,}|[\u4e00-\u9fa5]{2,8}/g) || [];
  for (const keyword of keywordMatches) {
    addAnchor(anchorMap, keyword, 'question', keyword.length >= 4 ? 2 : 1);
  }

  return [...anchorMap.values()].sort((a, b) => b.weight - a.weight || b.text.length - a.text.length);
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, match => `\\${match}`);
}

function buildLikeWhere(anchors) {
  const terms = anchors.slice(0, 10).map(anchor => anchor.text).filter(Boolean);
  if (terms.length === 0) return { where: '', params: [] };

  const parts = [];
  const params = [];
  for (const term of terms) {
    const like = `%${escapeLike(term)}%`;
    parts.push(`(
      r.title LIKE ? ESCAPE '\\\\'
      OR r.content LIKE ? ESCAPE '\\\\'
      OR r.chapter LIKE ? ESCAPE '\\\\'
      OR p.title LIKE ? ESCAPE '\\\\'
    )`);
    params.push(like, like, like, like);
  }

  return { where: ` AND (${parts.join(' OR ')})`, params };
}

function countOccurrences(haystack, needle) {
  if (!haystack || !needle) return 0;
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

function scoreCandidate(row, anchors) {
  const fields = {
    title: asText(row.title),
    content: asText(row.content),
    chapter: asText(row.chapter),
    parentTitle: asText(row.parent_title),
    category: asText(row.category)
  };

  let score = 0;
  const matches = [];

  for (const anchor of anchors) {
    const term = anchor.text;
    const weight = anchor.weight || 1;
    let termScore = 0;
    const matchedFields = [];

    if (fields.title.includes(term)) {
      termScore += 10 * weight;
      matchedFields.push('title');
    }
    if (fields.chapter.includes(term)) {
      termScore += 7 * weight;
      matchedFields.push('chapter');
    }
    if (fields.parentTitle.includes(term)) {
      termScore += 6 * weight;
      matchedFields.push('parentTitle');
    }
    if (fields.category.includes(term)) {
      termScore += 4 * weight;
      matchedFields.push('category');
    }

    const contentHits = Math.min(countOccurrences(fields.content, term), 5);
    if (contentHits > 0) {
      termScore += contentHits * 2 * weight;
      matchedFields.push('content');
    }

    if (termScore > 0) {
      score += termScore;
      matches.push({ anchor: term, score: termScore, fields: [...new Set(matchedFields)] });
    }
  }

  if (row.clause_number) score += 0.5;

  return { score, matches };
}

function uniqueValues(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const text = asText(value);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}

export async function navigatePolicyIndex(question, slots = {}, ruleResult = {}, options = {}) {
  const trace = [];
  let anchors = [];

  try {
    anchors = collectAnchors(question, slots, ruleResult);
    trace.push({ step: 'anchors_collected', count: anchors.length, anchors: anchors.map(a => a.text).slice(0, 20) });

    if (anchors.length === 0) {
      trace.push({ step: 'skip_query', reason: 'no_anchors' });
      return emptyResult(trace, anchors);
    }

    const limit = Math.max(1, Math.min(Number(options.limit) || DEFAULT_LIMIT, 50));
    const scanLimit = Math.max(limit, Math.min(Number(options.scanLimit) || DEFAULT_SCAN_LIMIT, 1000));
    const pool = await getPool();
    const likeWhere = buildLikeWhere(anchors);

    const sql = `
      SELECT r.id, r.title, r.content, r.category, r.clause_number, r.chapter,
             r.parent_regulation_id, r.regulation_type, r.internal_level,
             p.title AS parent_title
      FROM regulations r
      LEFT JOIN regulations p ON r.parent_regulation_id = p.id
      WHERE r.is_clause = TRUE
        AND r.status = 'active'
        ${likeWhere.where}
      ORDER BY r.parent_regulation_id, CAST(r.clause_number AS UNSIGNED), r.title
      LIMIT ${scanLimit}
    `;

    const [rows] = await pool.execute(sql, likeWhere.params);
    trace.push({ step: 'db_query', rows: rows.length, scanLimit });

    if (!rows.length) {
      trace.push({ step: 'no_candidates' });
      return emptyResult(trace, anchors);
    }

    const candidates = rows
      .map(row => {
        const scored = scoreCandidate(row, anchors);
        return {
          id: row.id,
          parentId: row.parent_regulation_id || null,
          title: row.title || '',
          parentTitle: row.parent_title || '',
          chapter: row.chapter || '',
          clauseNumber: row.clause_number || '',
          category: row.category || '',
          score: Number(scored.score.toFixed(2)),
          matches: scored.matches
        };
      })
      .filter(candidate => candidate.score > 0)
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'zh-Hans-CN'))
      .slice(0, limit);

    trace.push({ step: 'scored', candidates: candidates.length, limit });

    return {
      candidateDocIds: uniqueValues(candidates.map(candidate => candidate.id)),
      candidateParentIds: uniqueValues(candidates.map(candidate => candidate.parentId)),
      anchors,
      trace,
      candidates
    };
  } catch (error) {
    console.warn('[PageIndex] navigation failed:', error?.message || error);
    trace.push({
      step: 'error',
      message: error?.message || String(error),
      code: error?.code || null
    });
    return emptyResult(trace, anchors);
  }
}

export default navigatePolicyIndex;
