import crypto from 'crypto';
import { ragService } from './ragService.js';

const DEFAULT_SOURCE_TYPES = ['policy_wiki', 'knowledge_chunk'];
const DEFAULT_QUERY_LIMIT = 12;
const DEFAULT_SOURCE_TEXT_LIMIT = 1200;
const HASH_EMBEDDING_MODEL = 'hash-cjk-384';
const HASH_EMBEDDING_DIMENSION = 384;

function stableHash(value = '') {
  return crypto.createHash('sha1').update(String(value || '')).digest('hex');
}

function safeJson(value) {
  return JSON.stringify(value ?? {});
}

function parseJson(value, fallback = null) {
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

function truncateText(text = '', limit = DEFAULT_SOURCE_TEXT_LIMIT) {
  const normalized = normalizeText(text);
  const configuredLimit = Number(process.env.KB_EMBED_SOURCE_TEXT_LIMIT || limit);
  const safeLimit = Number.isFinite(configuredLimit)
    ? Math.max(300, Math.min(configuredLimit, 3000))
    : limit;
  return normalized.length > safeLimit ? normalized.slice(0, safeLimit) : normalized;
}

function getEmbeddingModel() {
  if (process.env.KB_EMBEDDING_PROVIDER === 'hash') return HASH_EMBEDDING_MODEL;
  if (process.env.LLM_PROVIDER === 'internal') {
    return process.env.LLM_INTERNAL_EMBED_MODEL || process.env.LLM_EMBED_MODEL || 'nomic-embed-text';
  }
  return process.env.LLM_EMBED_MODEL || 'nomic-embed-text';
}

function hashIndex(token) {
  const digest = crypto.createHash('sha1').update(token).digest();
  return digest.readUInt32BE(0) % HASH_EMBEDDING_DIMENSION;
}

function localHashEmbedding(text = '') {
  const normalized = normalizeText(text).toLowerCase();
  const vector = new Array(HASH_EMBEDDING_DIMENSION).fill(0);
  const cjkText = (normalized.match(/[\u4e00-\u9fa5]+/g) || []).join('');
  const latinTokens = normalized.match(/[a-z0-9_]{2,}/g) || [];

  for (const word of latinTokens) {
    vector[hashIndex(`w:${word}`)] += 1.5;
  }
  for (let n = 1; n <= 4; n++) {
    for (let i = 0; i <= cjkText.length - n; i++) {
      const gram = cjkText.slice(i, i + n);
      vector[hashIndex(`c${n}:${gram}`)] += n === 1 ? 0.4 : n === 2 ? 1 : 1.25;
    }
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm > 0 ? vector.map(value => value / norm) : vector;
}

async function embedKnowledgeText(text, model) {
  if (model === HASH_EMBEDDING_MODEL || process.env.KB_EMBEDDING_PROVIDER === 'hash') {
    return localHashEmbedding(text);
  }
  return ragService.embedText(text);
}

async function resolveSearchEmbeddingModel(pool, requestedModel) {
  const [requestedRows] = await pool.execute(
    `SELECT COUNT(*) AS count
     FROM kb_embeddings
     WHERE embedding_model = ? AND status = 'ready'`,
    [requestedModel]
  );
  if (Number(requestedRows?.[0]?.count || 0) > 0) return requestedModel;

  if (process.env.KB_EMBEDDING_PROVIDER === 'api-strict') return requestedModel;

  const [hashRows] = await pool.execute(
    `SELECT COUNT(*) AS count
     FROM kb_embeddings
     WHERE embedding_model = ? AND status = 'ready'`,
    [HASH_EMBEDDING_MODEL]
  );
  if (Number(hashRows?.[0]?.count || 0) > 0) {
    return HASH_EMBEDDING_MODEL;
  }

  return requestedModel;
}

function cosineSimilarity(a = [], b = []) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = Number(a[i]) || 0;
    const bv = Number(b[i]) || 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function ensureKnowledgeEmbeddingTables(poolOrConn) {
  await poolOrConn.execute(`
    CREATE TABLE IF NOT EXISTS kb_embeddings (
      id VARCHAR(64) PRIMARY KEY,
      source_type VARCHAR(40) NOT NULL,
      source_id VARCHAR(64) NOT NULL,
      source_title VARCHAR(500),
      content_hash CHAR(40) NOT NULL,
      embedding_model VARCHAR(120) NOT NULL,
      dimension INT NOT NULL DEFAULT 0,
      vector_json LONGTEXT NOT NULL,
      text_preview TEXT,
      metadata JSON DEFAULT NULL,
      status VARCHAR(30) DEFAULT 'ready',
      error_message TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_embedding_source_model (source_type, source_id, embedding_model),
      INDEX idx_source (source_type, source_id),
      INDEX idx_model (embedding_model),
      INDEX idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function embeddingIdFor(sourceType, sourceId, model) {
  return `emb-${stableHash(`${sourceType}:${sourceId}:${model}`).slice(0, 32)}`;
}

export function toEmbeddingSourceText(record = {}) {
  return truncateText([
    record.title,
    record.contextHeader,
    record.summary,
    record.content,
    record.keywordsText
  ].filter(Boolean).join('\n'));
}

async function upsertEmbedding(poolOrConn, source, vector, model) {
  const text = toEmbeddingSourceText(source);
  const contentHash = stableHash(text);
  const id = embeddingIdFor(source.sourceType, source.sourceId, model);
  await poolOrConn.execute(
    `INSERT INTO kb_embeddings
       (id, source_type, source_id, source_title, content_hash, embedding_model,
        dimension, vector_json, text_preview, metadata, status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', NULL)
     ON DUPLICATE KEY UPDATE
       source_title = VALUES(source_title),
       content_hash = VALUES(content_hash),
       dimension = VALUES(dimension),
       vector_json = VALUES(vector_json),
       text_preview = VALUES(text_preview),
       metadata = VALUES(metadata),
       status = 'ready',
       error_message = NULL,
       updated_at = CURRENT_TIMESTAMP`,
    [
      id,
      source.sourceType,
      source.sourceId,
      source.title || '',
      contentHash,
      model,
      vector.length,
      safeJson(vector),
      text.slice(0, 1000),
      safeJson(source.metadata || {})
    ]
  );
}

async function markEmbeddingError(poolOrConn, source, model, error) {
  const text = toEmbeddingSourceText(source);
  const id = embeddingIdFor(source.sourceType, source.sourceId, model);
  await poolOrConn.execute(
    `INSERT INTO kb_embeddings
       (id, source_type, source_id, source_title, content_hash, embedding_model,
        dimension, vector_json, text_preview, metadata, status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, 0, '[]', ?, ?, 'error', ?)
     ON DUPLICATE KEY UPDATE
       source_title = VALUES(source_title),
       content_hash = VALUES(content_hash),
       text_preview = VALUES(text_preview),
       metadata = VALUES(metadata),
       status = 'error',
       error_message = VALUES(error_message),
       updated_at = CURRENT_TIMESTAMP`,
    [
      id,
      source.sourceType,
      source.sourceId,
      source.title || '',
      stableHash(text),
      model,
      text.slice(0, 1000),
      safeJson(source.metadata || {}),
      String(error?.message || error || 'embedding failed').slice(0, 1000)
    ]
  );
}

export async function listEmbeddingSources(pool, options = {}) {
  const sourceTypes = options.sourceTypes || DEFAULT_SOURCE_TYPES;
  const sources = [];

  if (sourceTypes.includes('policy_wiki')) {
    const [rows] = await pool.execute(
      `SELECT id, slug, title, page_type, summary, content, keywords_text,
              source_regulation_id, source_refs, char_count
       FROM policy_wiki_pages
       WHERE status = 'published'
       ORDER BY updated_at DESC`
    );
    sources.push(...rows.map(row => ({
      sourceType: 'policy_wiki',
      sourceId: row.id,
      title: row.title,
      summary: row.summary,
      content: row.content,
      keywordsText: row.keywords_text,
      metadata: {
        slug: row.slug,
        pageType: row.page_type,
        sourceRegulationId: row.source_regulation_id,
        sourceRefs: parseJson(row.source_refs, []),
        charCount: row.char_count
      }
    })));
  }

  if (sourceTypes.includes('knowledge_chunk')) {
    const [rows] = await pool.execute(
      `SELECT id, regulation_id, parent_regulation_id, parent_chunk_id, chunk_index,
              chunk_type, title, content, context_header, category, regulation_type,
              internal_level, char_count, token_estimate
       FROM knowledge_chunks
       WHERE chunk_type = 'text'
       ORDER BY updated_at DESC`
    );
    sources.push(...rows.map(row => ({
      sourceType: 'knowledge_chunk',
      sourceId: row.id,
      title: row.title,
      contextHeader: row.context_header,
      content: row.content,
      metadata: {
        regulationId: row.regulation_id,
        parentRegulationId: row.parent_regulation_id,
        parentChunkId: row.parent_chunk_id,
        chunkIndex: row.chunk_index,
        chunkType: row.chunk_type,
        category: row.category,
        regulationType: row.regulation_type,
        internalLevel: row.internal_level,
        charCount: row.char_count,
        tokenEstimate: row.token_estimate
      }
    })));
  }

  return sources;
}

export async function rebuildKnowledgeEmbeddings(pool, options = {}) {
  await ensureKnowledgeEmbeddingTables(pool);
  const model = options.model || getEmbeddingModel();
  const force = options.force === true;
  const limit = Number(options.limit || 0);
  const sources = await listEmbeddingSources(pool, options);
  const selectedSources = limit > 0 ? sources.slice(0, limit) : sources;
  let indexed = 0;
  let skipped = 0;
  let failed = 0;

  for (const source of selectedSources) {
    const text = toEmbeddingSourceText(source);
    if (!text) {
      skipped += 1;
      continue;
    }
    const contentHash = stableHash(text);
    if (!force) {
      const [existing] = await pool.execute(
        `SELECT id FROM kb_embeddings
         WHERE source_type = ? AND source_id = ? AND embedding_model = ?
           AND content_hash = ? AND status = 'ready'
         LIMIT 1`,
        [source.sourceType, source.sourceId, model, contentHash]
      );
      if (existing.length) {
        skipped += 1;
        continue;
      }
    }

    try {
      const vector = await embedKnowledgeText(text, model);
      if (!Array.isArray(vector) || vector.length === 0) throw new Error('embedding vector is empty');
      await upsertEmbedding(pool, source, vector, model);
      indexed += 1;
    } catch (error) {
      failed += 1;
      await markEmbeddingError(pool, source, model, error);
    }
  }

  return {
    model,
    totalSources: sources.length,
    selectedSources: selectedSources.length,
    indexed,
    skipped,
    failed
  };
}

async function hydrateDenseRows(pool, scoredRows) {
  const wikiIds = scoredRows.filter(row => row.source_type === 'policy_wiki').map(row => row.source_id);
  const chunkIds = scoredRows.filter(row => row.source_type === 'knowledge_chunk').map(row => row.source_id);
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

  return scoredRows.map((row, index) => {
    if (row.source_type === 'policy_wiki') {
      const page = wikiMap.get(row.source_id);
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
        score: row.denseScore,
        denseScore: row.denseScore,
        rank: index + 1,
        source: 'policy_wiki_dense'
      };
    }

    const chunk = chunkMap.get(row.source_id);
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
      score: row.denseScore,
      denseScore: row.denseScore,
      rank: index + 1,
      source: 'knowledge_chunk_dense'
    };
  }).filter(Boolean);
}

export async function searchDenseKnowledge(pool, query, options = {}) {
  if (process.env.ENABLE_DENSE_RETRIEVAL === 'false') return [];
  await ensureKnowledgeEmbeddingTables(pool);

  const requestedModel = options.model || getEmbeddingModel();
  const model = await resolveSearchEmbeddingModel(pool, requestedModel);
  const limit = Math.max(1, Math.min(Number(options.limit) || DEFAULT_QUERY_LIMIT, 50));
  const minScore = Number(options.minScore ?? process.env.KB_DENSE_MIN_SCORE ?? 0.2);
  const sourceTypes = options.sourceTypes || DEFAULT_SOURCE_TYPES;
  const queryVector = await embedKnowledgeText(query, model);
  if (!Array.isArray(queryVector) || queryVector.length === 0) return [];

  const [rows] = await pool.execute(
    `SELECT source_type, source_id, source_title, vector_json, dimension
     FROM kb_embeddings
     WHERE embedding_model = ? AND status = 'ready'
       AND source_type IN (${sourceTypes.map(() => '?').join(',')})`,
    [model, ...sourceTypes]
  );

  const scoredRows = rows
    .map(row => {
      const vector = parseJson(row.vector_json, []);
      return {
        ...row,
        denseScore: cosineSimilarity(queryVector, vector)
      };
    })
    .filter(row => row.denseScore >= minScore)
    .sort((a, b) => b.denseScore - a.denseScore)
    .slice(0, limit);

  return hydrateDenseRows(pool, scoredRows);
}

export default {
  ensureKnowledgeEmbeddingTables,
  listEmbeddingSources,
  rebuildKnowledgeEmbeddings,
  searchDenseKnowledge
};
