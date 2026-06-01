import { randomUUID } from 'crypto';

function safeJson(value) {
  return JSON.stringify(value ?? []);
}

function parseJson(value, fallback = []) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function normalizeText(text = '') {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, match => `\\${match}`);
}

const ENTITY_DEFS = Object.freeze([
  {
    key: 'purchaser',
    name: '采购人',
    type: 'subject',
    aliases: ['采购人', '采购单位', '预算单位', '需求单位', '政府单位'],
    relationHints: ['must_handle', 'publishes', 'requires']
  },
  {
    key: 'agency',
    name: '采购代理机构',
    type: 'subject',
    aliases: ['采购代理机构', '代理机构', '采购中心', '集中采购机构'],
    relationHints: ['must_handle', 'publishes']
  },
  {
    key: 'supplier',
    name: '供应商',
    type: 'subject',
    aliases: ['供应商', '投标人', '响应供应商', '成交供应商', '中标供应商'],
    relationHints: ['may_submit']
  },
  {
    key: 'finance_department',
    name: '财政部门',
    type: 'subject',
    aliases: ['财政部门', '财政部', '政府采购监督管理部门', '监管部门'],
    relationHints: ['approves', 'must_handle']
  },
  {
    key: 'review_expert',
    name: '评审专家',
    type: 'subject',
    aliases: ['评审专家', '评标专家', '专家', '评标委员会成员', '评审小组成员'],
    relationHints: ['member_of']
  },
  {
    key: 'review_committee',
    name: '评标/评审委员会',
    type: 'subject',
    aliases: ['评标委员会', '评审委员会', '评审小组', '谈判小组', '磋商小组', '询价小组'],
    relationHints: ['requires']
  },
  {
    key: 'open_tender',
    name: '公开招标',
    type: 'procurement_method',
    aliases: ['公开招标', '招标采购'],
    relationHints: ['requires']
  },
  {
    key: 'single_source',
    name: '单一来源',
    type: 'procurement_method',
    aliases: ['单一来源', '单一来源采购', '唯一供应商'],
    relationHints: ['requires', 'approves']
  },
  {
    key: 'competitive_negotiation',
    name: '竞争性谈判',
    type: 'procurement_method',
    aliases: ['竞争性谈判', '谈判采购'],
    relationHints: ['requires']
  },
  {
    key: 'inquiry',
    name: '询价',
    type: 'procurement_method',
    aliases: ['询价', '询价采购'],
    relationHints: ['requires']
  },
  {
    key: 'framework_agreement',
    name: '框架协议',
    type: 'procurement_method',
    aliases: ['框架协议', '框架协议采购', '电子卖场', '协议供货'],
    relationHints: ['requires']
  },
  {
    key: 'procurement_file',
    name: '采购文件',
    type: 'procedure',
    aliases: ['采购文件', '招标文件', '谈判文件', '磋商文件', '询价通知书'],
    relationHints: ['publishes', 'correction']
  },
  {
    key: 'opening_review',
    name: '开标/评审',
    type: 'procedure',
    aliases: ['开标', '评标', '评审', '资格审查', '符合性审查'],
    relationHints: ['belongs_to_stage']
  },
  {
    key: 'award_notice',
    name: '中标/成交结果公告',
    type: 'procedure',
    aliases: ['中标公告', '中标结果公告', '成交公告', '成交结果公告', '中标公示', '公示期'],
    relationHints: ['publishes']
  },
  {
    key: 'contract',
    name: '合同',
    type: 'procedure',
    aliases: ['合同', '签订合同', '合同履行', '合同变更', '追加采购'],
    relationHints: ['requires']
  },
  {
    key: 'acceptance',
    name: '验收',
    type: 'procedure',
    aliases: ['验收', '履约验收', '验收书', '支付'],
    relationHints: ['requires']
  },
  {
    key: 'challenge',
    name: '质疑',
    type: 'issue',
    aliases: ['质疑', '质疑函', '质疑答复', '提出质疑'],
    relationHints: ['may_submit', 'must_handle', 'has_deadline']
  },
  {
    key: 'complaint',
    name: '投诉',
    type: 'issue',
    aliases: ['投诉', '投诉书', '投诉处理', '财政部门处理投诉'],
    relationHints: ['may_submit', 'must_handle', 'has_deadline']
  },
  {
    key: 'objection_report',
    name: '异议/举报线索',
    type: 'issue',
    aliases: ['异议', '举报', '反馈问题', '反映问题', '书面意见'],
    relationHints: ['may_submit', 'must_handle']
  },
  {
    key: 'pause_restart',
    name: '暂停/重新组织',
    type: 'action',
    aliases: ['暂停', '停止评标', '中止', '终止', '重新评审', '重新组建', '重新招标', '废标'],
    relationHints: ['triggers']
  },
  {
    key: 'expert_replacement',
    name: '专家补足/更换',
    type: 'action',
    aliases: ['补足', '补抽', '更换专家', '重新抽取', '无法及时补足'],
    relationHints: ['triggers']
  },
  {
    key: 'deadline',
    name: '期限',
    type: 'constraint',
    aliases: ['期限', '工作日', '公告期限', '公示期', '七个工作日', '7个工作日'],
    relationHints: ['has_deadline']
  },
  {
    key: 'approval_record',
    name: '审批/备案/记录',
    type: 'constraint',
    aliases: ['批准', '审批', '备案', '报批', '记录', '留痕', '书面记录', '报告'],
    relationHints: ['requires']
  }
]);

const RELATION_RULES = Object.freeze([
  { from: 'supplier', to: 'challenge', relation: 'MAY_SUBMIT', terms: [/供应商.*质疑|提出质疑|质疑函/] },
  { from: 'supplier', to: 'complaint', relation: 'MAY_SUBMIT', terms: [/供应商.*投诉|投诉书|提起投诉/] },
  { from: 'purchaser', to: 'challenge', relation: 'MUST_HANDLE', terms: [/采购人.*答复|采购人.*质疑|质疑答复/] },
  { from: 'agency', to: 'challenge', relation: 'MUST_HANDLE', terms: [/代理机构.*答复|代理机构.*质疑|质疑答复/] },
  { from: 'finance_department', to: 'complaint', relation: 'MUST_HANDLE', terms: [/财政部门.*投诉|投诉处理决定|处理投诉/] },
  { from: 'review_expert', to: 'review_committee', relation: 'MEMBER_OF', terms: [/评审专家|评标专家|评标委员会成员/] },
  { from: 'review_expert', to: 'expert_replacement', relation: 'TRIGGERS', terms: [/身体不适|健康.*原因|缺席|离场|回避|无法继续/] },
  { from: 'expert_replacement', to: 'pause_restart', relation: 'TRIGGERS', terms: [/无法及时补足|停止评标|重新组建|重新评审/] },
  { from: 'award_notice', to: 'challenge', relation: 'TRIGGERS', terms: [/中标|成交|结果公告|公示期|质疑/] },
  { from: 'award_notice', to: 'objection_report', relation: 'TRIGGERS', terms: [/中标|成交|公示|公告|异议|举报|反馈/] },
  { from: 'challenge', to: 'deadline', relation: 'HAS_DEADLINE', terms: [/七个工作日|7个工作日|期限|工作日/] },
  { from: 'complaint', to: 'deadline', relation: 'HAS_DEADLINE', terms: [/三十个工作日|30个工作日|期限|工作日/] },
  { from: 'single_source', to: 'approval_record', relation: 'REQUIRES', terms: [/单一来源|批准|公示|论证/] },
  { from: 'open_tender', to: 'deadline', relation: 'HAS_DEADLINE', terms: [/公开招标|招标公告|公告期限|二十日|20日/] }
]);

function entityIdFor(key) {
  return `entity-${key}`;
}

function sourceNodeId(sourceType, sourceId) {
  return `${sourceType}:${sourceId}`;
}

function extractEntitiesFromText(text = '') {
  const normalized = normalizeText(text);
  return ENTITY_DEFS
    .map(def => {
      const hits = def.aliases.filter(alias => normalized.includes(alias));
      return hits.length ? { ...def, hits } : null;
    })
    .filter(Boolean);
}

function matchRelationRules(text = '', entityKeys = new Set()) {
  return RELATION_RULES.filter(rule =>
    entityKeys.has(rule.from) &&
    entityKeys.has(rule.to) &&
    rule.terms.some(pattern => pattern.test(text))
  );
}

export async function ensurePolicyGraphTables(poolOrConn) {
  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS kb_entities (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(160) NOT NULL,
      entity_type VARCHAR(60) NOT NULL,
      aliases JSON DEFAULT NULL,
      keywords_text VARCHAR(1000),
      status VARCHAR(30) DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_entity_type (entity_type),
      INDEX idx_status (status),
      FULLTEXT INDEX ft_kb_entities (name, keywords_text)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS kb_relations (
      id VARCHAR(64) PRIMARY KEY,
      from_entity_id VARCHAR(64) NOT NULL,
      to_entity_id VARCHAR(64) NOT NULL,
      relation_type VARCHAR(60) NOT NULL,
      evidence_source_type VARCHAR(40),
      evidence_source_id VARCHAR(64),
      confidence DECIMAL(5,4) DEFAULT 0.7000,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_relation_evidence (from_entity_id, to_entity_id, relation_type, evidence_source_type, evidence_source_id),
      INDEX idx_from (from_entity_id),
      INDEX idx_to (to_entity_id),
      INDEX idx_relation_type (relation_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS kb_chunk_entities (
      id VARCHAR(64) PRIMARY KEY,
      source_type VARCHAR(40) NOT NULL,
      source_id VARCHAR(64) NOT NULL,
      entity_id VARCHAR(64) NOT NULL,
      relevance DECIMAL(8,4) DEFAULT 1.0000,
      matched_aliases JSON DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_source_entity (source_type, source_id, entity_id),
      INDEX idx_source (source_type, source_id),
      INDEX idx_entity (entity_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS kb_graph_edges (
      id VARCHAR(64) PRIMARY KEY,
      from_node_type VARCHAR(40) NOT NULL,
      from_node_id VARCHAR(120) NOT NULL,
      to_node_type VARCHAR(40) NOT NULL,
      to_node_id VARCHAR(120) NOT NULL,
      relation_type VARCHAR(60) NOT NULL,
      confidence DECIMAL(5,4) DEFAULT 0.7000,
      metadata JSON DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_graph_edge (from_node_type, from_node_id, to_node_type, to_node_id, relation_type),
      INDEX idx_from_node (from_node_type, from_node_id),
      INDEX idx_to_node (to_node_type, to_node_id),
      INDEX idx_graph_relation_type (relation_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function upsertEntity(conn, def) {
  await conn.execute(
    `INSERT INTO kb_entities (id, name, entity_type, aliases, keywords_text, status)
     VALUES (?, ?, ?, ?, ?, 'active')
     ON DUPLICATE KEY UPDATE
       name = VALUES(name),
       entity_type = VALUES(entity_type),
       aliases = VALUES(aliases),
       keywords_text = VALUES(keywords_text),
       status = 'active',
       updated_at = CURRENT_TIMESTAMP`,
    [
      entityIdFor(def.key),
      def.name,
      def.type,
      safeJson(def.aliases),
      [...def.aliases, def.name, ...(def.relationHints || [])].join(' ')
    ]
  );
}

async function insertSourceEntity(conn, source, entity) {
  await conn.execute(
    `INSERT INTO kb_chunk_entities
       (id, source_type, source_id, entity_id, relevance, matched_aliases)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       relevance = VALUES(relevance),
       matched_aliases = VALUES(matched_aliases)`,
    [
      randomUUID(),
      source.sourceType,
      source.sourceId,
      entityIdFor(entity.key),
      Math.min(1 + entity.hits.length * 0.2, 2),
      safeJson(entity.hits)
    ]
  );

  await conn.execute(
    `INSERT INTO kb_graph_edges
       (id, from_node_type, from_node_id, to_node_type, to_node_id, relation_type, confidence, metadata)
     VALUES (?, ?, ?, 'entity', ?, 'MENTIONS', ?, ?)
     ON DUPLICATE KEY UPDATE confidence = VALUES(confidence), metadata = VALUES(metadata)`,
    [
      randomUUID(),
      source.sourceType,
      source.sourceId,
      entityIdFor(entity.key),
      0.7,
      safeJson({ aliases: entity.hits, title: source.title })
    ]
  );
}

async function insertRelation(conn, rule, source) {
  await conn.execute(
    `INSERT INTO kb_relations
       (id, from_entity_id, to_entity_id, relation_type, evidence_source_type, evidence_source_id, confidence)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE confidence = GREATEST(confidence, VALUES(confidence))`,
    [
      randomUUID(),
      entityIdFor(rule.from),
      entityIdFor(rule.to),
      rule.relation,
      source.sourceType,
      source.sourceId,
      0.82
    ]
  );

  await conn.execute(
    `INSERT INTO kb_graph_edges
       (id, from_node_type, from_node_id, to_node_type, to_node_id, relation_type, confidence, metadata)
     VALUES (?, 'entity', ?, 'entity', ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE confidence = GREATEST(confidence, VALUES(confidence)), metadata = VALUES(metadata)`,
    [
      randomUUID(),
      entityIdFor(rule.from),
      entityIdFor(rule.to),
      rule.relation,
      0.82,
      safeJson({ evidenceSourceType: source.sourceType, evidenceSourceId: source.sourceId, title: source.title })
    ]
  );
}

async function listGraphSources(poolOrConn) {
  const [wikiRows] = await poolOrConn.execute(
    `SELECT id, title, page_type, summary, content, keywords_text
     FROM policy_wiki_pages
     WHERE status = 'published'`
  );
  const [chunkRows] = await poolOrConn.execute(
    `SELECT id, title, context_header, content, chunk_type
     FROM knowledge_chunks
     WHERE chunk_type = 'text'`
  );

  return [
    ...wikiRows.map(row => ({
      sourceType: 'policy_wiki',
      sourceId: row.id,
      title: row.title,
      text: [row.title, row.page_type, row.summary, row.keywords_text, row.content].filter(Boolean).join('\n')
    })),
    ...chunkRows.map(row => ({
      sourceType: 'knowledge_chunk',
      sourceId: row.id,
      title: row.title,
      text: [row.title, row.context_header, row.content].filter(Boolean).join('\n')
    }))
  ];
}

export async function rebuildPolicyGraph(pool, options = {}) {
  await ensurePolicyGraphTables(pool);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM kb_relations');
    await conn.execute('DELETE FROM kb_chunk_entities');
    await conn.execute('DELETE FROM kb_graph_edges');
    for (const def of ENTITY_DEFS) await upsertEntity(conn, def);

    const sources = await listGraphSources(conn);
    let linkedSources = 0;
    let entityMentions = 0;
    let relations = 0;

    for (const source of sources) {
      const entities = extractEntitiesFromText(source.text);
      if (!entities.length) continue;
      linkedSources += 1;
      entityMentions += entities.length;
      const entityKeys = new Set(entities.map(entity => entity.key));

      for (const entity of entities) {
        await insertSourceEntity(conn, source, entity);
      }

      const matchedRules = matchRelationRules(source.text, entityKeys);
      for (const rule of matchedRules) {
        await insertRelation(conn, rule, source);
        relations += 1;
      }
    }

    await conn.commit();
    return {
      sources: sources.length,
      linkedSources,
      entityMentions,
      relations,
      entityTypes: ENTITY_DEFS.length,
      mode: options.mode || 'mysql-lite'
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function fallbackEntitySearch(pool, query, limit = 8) {
  const terms = (normalizeText(query).match(/[A-Za-z0-9_]{2,}|[\u4e00-\u9fa5]{2,8}/g) || [])
    .slice(0, 8);
  if (!terms.length) return [];
  const where = [];
  const params = [];
  for (const term of terms) {
    const like = `%${escapeLike(term)}%`;
    where.push(`(name LIKE ? ESCAPE '\\\\' OR keywords_text LIKE ? ESCAPE '\\\\')`);
    params.push(like, like);
  }
  const [rows] = await pool.execute(
    `SELECT id, name, entity_type, aliases, keywords_text
     FROM kb_entities
     WHERE status = 'active' AND (${where.join(' OR ')})
     LIMIT ${Math.max(1, Math.min(limit, 20))}`,
    params
  );
  return rows;
}

async function hydrateGraphEvidence(pool, sourceRows, entityRows) {
  const wikiIds = sourceRows.filter(row => row.source_type === 'policy_wiki').map(row => row.source_id);
  const chunkIds = sourceRows.filter(row => row.source_type === 'knowledge_chunk').map(row => row.source_id);
  const wikiMap = new Map();
  const chunkMap = new Map();

  if (wikiIds.length) {
    const [rows] = await pool.execute(
      `SELECT id, source_regulation_id, slug, title, page_type, summary, content,
              keywords_text, source_refs, char_count
       FROM policy_wiki_pages
       WHERE id IN (${wikiIds.map(() => '?').join(',')}) AND status = 'published'`,
      wikiIds
    );
    for (const row of rows) wikiMap.set(row.id, row);
  }

  if (chunkIds.length) {
    const [rows] = await pool.execute(
      `SELECT id, regulation_id, parent_regulation_id, parent_chunk_id, chunk_index,
              chunk_type, title, content, context_header, category, regulation_type,
              internal_level, char_count, token_estimate
       FROM knowledge_chunks
       WHERE id IN (${chunkIds.map(() => '?').join(',')})`,
      chunkIds
    );
    for (const row of rows) chunkMap.set(row.id, row);
  }

  const entityById = new Map(entityRows.map(row => [row.id, row]));
  return sourceRows.map((source, index) => {
    const entity = entityById.get(source.entity_id);
    const graphPath = {
      entity: entity ? {
        id: entity.id,
        name: entity.name,
        type: entity.entity_type,
        aliases: parseJson(entity.aliases, [])
      } : null,
      relationType: source.relation_type || 'MENTIONS',
      hop: Number(source.hop || 0)
    };

    if (source.source_type === 'policy_wiki') {
      const page = wikiMap.get(source.source_id);
      if (!page) return null;
      return {
        id: page.id,
        sourceRegulationId: page.source_regulation_id,
        slug: page.slug,
        title: page.title,
        pageType: page.page_type,
        summary: page.summary,
        content: page.content,
        keywordsText: page.keywords_text,
        sourceRefs: parseJson(page.source_refs, []),
        charCount: page.char_count,
        score: Number(source.graph_score || 0),
        graphScore: Number(source.graph_score || 0),
        graphPath,
        rank: index + 1,
        source: 'policy_wiki_graph'
      };
    }

    const chunk = chunkMap.get(source.source_id);
    if (!chunk) return null;
    return {
      id: chunk.id,
      regulationId: chunk.regulation_id,
      parentRegulationId: chunk.parent_regulation_id,
      parentChunkId: chunk.parent_chunk_id,
      chunkIndex: chunk.chunk_index,
      chunkType: chunk.chunk_type,
      title: chunk.title,
      content: chunk.content,
      contextHeader: chunk.context_header,
      category: chunk.category,
      regulationType: chunk.regulation_type,
      internalLevel: chunk.internal_level,
      charCount: chunk.char_count,
      tokenEstimate: chunk.token_estimate,
      score: Number(source.graph_score || 0),
      graphScore: Number(source.graph_score || 0),
      graphPath,
      rank: index + 1,
      source: 'knowledge_chunk_graph'
    };
  }).filter(Boolean);
}

function graphQueryBoost(result, query = '', queryEntities = []) {
  const haystack = normalizeText([
    result.title,
    result.summary,
    result.contextHeader,
    result.content
  ].filter(Boolean).join(' '));
  let boost = 0;
  const terms = (normalizeText(query).match(/[\u4e00-\u9fa5]{2,8}|[A-Za-z0-9_]{2,}/g) || [])
    .slice(0, 12);
  for (const term of terms) {
    if (haystack.includes(term)) boost += term.length >= 4 ? 6 : 2;
  }
  for (const entity of queryEntities) {
    for (const alias of entity.aliases || []) {
      if (haystack.includes(alias)) boost += alias.length >= 4 ? 8 : 3;
    }
  }
  if (result.pageType === 'scenario') boost += 8;
  if (/身体不适|健康|无法继续|补足|更换|重新组建/.test(query) && /身体不适|健康|无法继续|补足|更换|重新组建/.test(haystack)) {
    boost += 70;
  }
  if (/中标|成交|公示|公告|举报|异议|质疑|投诉/.test(query) && /中标|成交|公示|公告|举报|异议|质疑|投诉/.test(haystack)) {
    boost += 20;
  }
  return boost;
}

export async function searchPolicyGraph(pool, query, options = {}) {
  if (process.env.ENABLE_GRAPH_RETRIEVAL === 'false') return [];
  await ensurePolicyGraphTables(pool);
  const limit = Math.max(1, Math.min(Number(options.limit) || 12, 50));
  const queryEntities = extractEntitiesFromText(query);
  let entityRows = queryEntities.map(entity => ({
    id: entityIdFor(entity.key),
    name: entity.name,
    entity_type: entity.type,
    aliases: entity.aliases
  }));

  if (!entityRows.length) {
    entityRows = await fallbackEntitySearch(pool, query, 8);
  }
  if (!entityRows.length) return [];

  const entityIds = [...new Set(entityRows.map(row => row.id))];
  const [relatedRows] = await pool.execute(
    `SELECT from_entity_id AS entity_id, relation_type, 1 AS hop
     FROM kb_relations
     WHERE to_entity_id IN (${entityIds.map(() => '?').join(',')})
     UNION
     SELECT to_entity_id AS entity_id, relation_type, 1 AS hop
     FROM kb_relations
     WHERE from_entity_id IN (${entityIds.map(() => '?').join(',')})`,
    [...entityIds, ...entityIds]
  );
  const relatedEntityIds = relatedRows.map(row => row.entity_id);
  const allEntityIds = [...new Set([...entityIds, ...relatedEntityIds])];

  const [allEntityRows] = await pool.execute(
    `SELECT id, name, entity_type, aliases, keywords_text
     FROM kb_entities
     WHERE id IN (${allEntityIds.map(() => '?').join(',')})`,
    allEntityIds
  );

  const [sourceRows] = await pool.execute(
    `SELECT ce.source_type, ce.source_id,
            SUBSTRING_INDEX(GROUP_CONCAT(ce.entity_id ORDER BY CASE WHEN ce.entity_id IN (${entityIds.map(() => '?').join(',')}) THEN 0 ELSE 1 END, ce.relevance DESC), ',', 1) AS entity_id,
            MIN(CASE WHEN ce.entity_id IN (${entityIds.map(() => '?').join(',')}) THEN 0 ELSE 1 END) AS hop,
            SUM(CASE WHEN ce.entity_id IN (${entityIds.map(() => '?').join(',')}) THEN 2.0 ELSE 1.1 END * ce.relevance) AS graph_score,
            MAX(r.relation_type) AS relation_type
     FROM kb_chunk_entities ce
     LEFT JOIN kb_relations r
       ON (r.from_entity_id IN (${entityIds.map(() => '?').join(',')}) AND r.to_entity_id = ce.entity_id)
       OR (r.to_entity_id IN (${entityIds.map(() => '?').join(',')}) AND r.from_entity_id = ce.entity_id)
     WHERE ce.entity_id IN (${allEntityIds.map(() => '?').join(',')})
     GROUP BY ce.source_type, ce.source_id
     ORDER BY graph_score DESC, hop ASC
     LIMIT ${Math.min(Math.max(limit * 20, 120), 500)}`,
    [...entityIds, ...entityIds, ...entityIds, ...entityIds, ...entityIds, ...allEntityIds]
  );

  const hydrated = await hydrateGraphEvidence(pool, sourceRows, allEntityRows);
  return hydrated
    .map(result => {
      const boostedScore = Number(result.score || 0) + graphQueryBoost(result, query, queryEntities);
      return {
        ...result,
        score: boostedScore,
        graphScore: boostedScore
      };
    })
    .sort((a, b) => (b.graphScore || 0) - (a.graphScore || 0))
    .slice(0, limit);
}

export default {
  ensurePolicyGraphTables,
  rebuildPolicyGraph,
  searchPolicyGraph
};
