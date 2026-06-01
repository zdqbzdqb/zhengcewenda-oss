import { randomUUID } from 'crypto';
import { POLICY_TAGS, POLICY_TAG_BY_ID } from '../config/policyTaxonomy.js';
import { tagPolicyClause, normalizePolicyTags } from './policyTagger.js';

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function normalizePlanTagIds(tags = []) {
  return unique(asArray(tags).map(tag => {
    if (typeof tag === 'string') return mapPlannerTagToPolicyTagId(tag);
    return tag?.tagId || tag?.id || null;
  }).filter(Boolean));
}

export function mapPlannerTagToPolicyTagId(tag) {
  const map = {
    government_procurement: 'domain-government-procurement',
    goods: 'subject-goods',
    services: 'subject-services',
    engineering: 'subject-works',
    it: 'subject-it-software',
    computer: 'subject-computer',
    office_equipment: 'subject-office-equipment',
    procurement_method: 'decision-procurement-method',
    centralized_procurement_catalog: 'decision-centralized-catalog',
    open_tender_threshold: 'threshold-open-tender-quota',
    distributed_procurement_limit: 'threshold-procurement-quota',
    open_tender: 'method-open-tender',
    framework_agreement: 'method-framework-agreement',
    agreement_supply: 'method-agreement-supply',
    electronic_marketplace: 'method-electronic-marketplace',
    single_source: 'method-single-source',
    inquiry: 'method-inquiry',
    competitive_negotiation: 'method-competitive-negotiation',
    imported: 'scenario-imported-products',
    confidential: 'scenario-confidential',
    urgent: 'scenario-emergency'
  };

  return POLICY_TAG_BY_ID[tag] ? tag : map[tag] || null;
}

export async function ensurePolicyTagTables(pool) {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS policy_tags (
      id VARCHAR(64) PRIMARY KEY,
      dimension VARCHAR(50) NOT NULL,
      label VARCHAR(100) NOT NULL,
      description VARCHAR(500),
      aliases JSON,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_dimension_label (dimension, label),
      INDEX idx_dimension (dimension)
    )
  `);

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS regulation_clause_tags (
      id VARCHAR(36) PRIMARY KEY,
      regulation_id VARCHAR(36) NOT NULL,
      parent_regulation_id VARCHAR(36),
      tag_id VARCHAR(64) NOT NULL,
      dimension VARCHAR(50) NOT NULL,
      label VARCHAR(100) NOT NULL,
      confidence DECIMAL(5,4) DEFAULT 1.0000,
      source VARCHAR(50) DEFAULT 'rule',
      evidence VARCHAR(500),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_clause_tag (regulation_id, tag_id),
      INDEX idx_regulation (regulation_id),
      INDEX idx_parent (parent_regulation_id),
      INDEX idx_tag (tag_id),
      INDEX idx_dimension_label (dimension, label)
    )
  `);
}

export async function upsertPolicyTaxonomy(pool) {
  await ensurePolicyTagTables(pool);

  for (const tag of POLICY_TAGS) {
    await pool.execute(
      `INSERT INTO policy_tags (id, dimension, label, description, aliases)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         dimension = VALUES(dimension),
         label = VALUES(label),
         description = VALUES(description),
         aliases = VALUES(aliases)`,
      [
        tag.tagId,
        tag.dimension,
        tag.label,
        tag.description || null,
        JSON.stringify(tag.aliases || [])
      ]
    );
  }
}

export async function saveClauseTags(pool, clause, tags, options = {}) {
  if (!options.skipEnsure) await ensurePolicyTagTables(pool);
  const normalized = normalizePolicyTags(tags);
  const regulationId = clause?.id || clause?.regulation_id;
  if (!regulationId || normalized.length === 0) return { saved: 0 };

  let saved = 0;
  for (const tag of normalized) {
    await pool.execute(
      `INSERT INTO regulation_clause_tags
       (id, regulation_id, parent_regulation_id, tag_id, dimension, label, confidence, source, evidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         parent_regulation_id = VALUES(parent_regulation_id),
         dimension = VALUES(dimension),
         label = VALUES(label),
         confidence = VALUES(confidence),
         source = VALUES(source),
         evidence = VALUES(evidence)`,
      [
        randomUUID(),
        regulationId,
        clause.parent_regulation_id || clause.parentId || null,
        tag.tagId,
        tag.dimension,
        tag.label,
        tag.confidence,
        tag.source || 'rule',
        JSON.stringify(tag.evidence || []).substring(0, 500)
      ]
    );
    saved++;
  }

  return { saved };
}

export async function tagAndSaveClause(pool, clause, options = {}) {
  const tags = tagPolicyClause({
    title: clause.title,
    content: clause.content,
    category: clause.category,
    chapter: clause.chapter,
    regulationType: clause.regulation_type || clause.regulationType,
    internalLevel: clause.internal_level || clause.internalLevel
  });
  const result = await saveClauseTags(pool, clause, tags, options);
  return { ...result, tags };
}

function buildTagFilterSql(tagIds, alias) {
  if (tagIds.length === 0) return { sql: '', params: [] };
  return {
    sql: `
      AND EXISTS (
        SELECT 1 FROM regulation_clause_tags ${alias}
        WHERE ${alias}.regulation_id = r.id
          AND ${alias}.tag_id IN (${tagIds.map(() => '?').join(',')})
      )
    `,
    params: tagIds
  };
}

export async function findClauseCandidatesByTags(pool, retrievalPlan = {}, options = {}) {
  await ensurePolicyTagTables(pool);

  const mustTagIds = normalizePlanTagIds(retrievalPlan.mustTags);
  const shouldTagIds = normalizePlanTagIds(retrievalPlan.shouldTags);
  const excludeTagIds = normalizePlanTagIds(retrievalPlan.excludeTags);
  const limit = Math.max(1, Math.min(Number(options.limit) || 80, 300));
  const trace = [{ step: 'normalize_tags', mustTagIds, shouldTagIds, excludeTagIds }];

  if (mustTagIds.length === 0 && shouldTagIds.length === 0) {
    trace.push({ step: 'skip', reason: 'no_tags' });
    return { candidateDocIds: [], candidateParentIds: [], candidates: [], trace };
  }

  const mustFilter = buildTagFilterSql(mustTagIds, 'must_tags');
  const excludeFilter = buildTagFilterSql(excludeTagIds, 'exclude_tags');
  const scoreTagIds = unique([...mustTagIds, ...shouldTagIds]);

  const sql = `
    SELECT r.id, r.parent_regulation_id,
           COUNT(DISTINCT score_tags.tag_id) AS matched_tags,
           SUM(CASE WHEN score_tags.tag_id IN (${shouldTagIds.length ? shouldTagIds.map(() => '?').join(',') : 'NULL'}) THEN 1 ELSE 0 END) AS should_hits
    FROM regulations r
    JOIN regulation_clause_tags score_tags ON score_tags.regulation_id = r.id
    WHERE r.is_clause = TRUE
      AND r.status = 'active'
      AND score_tags.tag_id IN (${scoreTagIds.map(() => '?').join(',')})
      ${mustFilter.sql}
      ${excludeTagIds.length ? `AND NOT EXISTS (
        SELECT 1 FROM regulation_clause_tags excluded_tags
        WHERE excluded_tags.regulation_id = r.id
          AND excluded_tags.tag_id IN (${excludeTagIds.map(() => '?').join(',')})
      )` : ''}
    GROUP BY r.id, r.parent_regulation_id
    ORDER BY matched_tags DESC, should_hits DESC, r.id DESC
    LIMIT ${limit}
  `;

  const params = [
    ...shouldTagIds,
    ...scoreTagIds,
    ...mustFilter.params,
    ...excludeTagIds
  ];

  const [rows] = await pool.execute(sql, params);
  const candidates = rows.map(row => ({
    id: row.id,
    parentId: row.parent_regulation_id || null,
    matchedTags: Number(row.matched_tags || 0),
    shouldHits: Number(row.should_hits || 0)
  }));

  trace.push({ step: 'db_query', rows: candidates.length, limit });
  return {
    candidateDocIds: candidates.map(candidate => candidate.id),
    candidateParentIds: unique(candidates.map(candidate => candidate.parentId)),
    candidates,
    trace
  };
}

export default {
  ensurePolicyTagTables,
  upsertPolicyTaxonomy,
  saveClauseTags,
  tagAndSaveClause,
  findClauseCandidatesByTags,
  mapPlannerTagToPolicyTagId
};
