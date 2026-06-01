import { getPool } from '../models/mysqlModel.js';
import { enrichWithKnowledgeChunks } from './hybridPolicyRetriever.js';
import { ensureKnowledgeChunkTables } from './knowledgeChunkRepository.js';
import { ensureKnowledgeEmbeddingTables } from './embeddingRepository.js';
import { ensurePolicyGraphTables } from './policyGraphRepository.js';
import { ensurePolicyWikiTables } from './policyWikiRepository.js';

export const DEFAULT_KNOWLEDGE_AUDIT_QUERIES = Object.freeze([
  '价格虚高问题处理应该怎么办',
  '达到多少金额需要公开招标',
  '评审专家无法继续评审如何处理',
  '中标公示期收到举报怎么处理'
]);

async function countOne(pool, sql) {
  const [[row]] = await pool.execute(sql);
  return Number(Object.values(row || {})[0] || 0);
}

export async function getKnowledgeBuildStats(pool) {
  await ensurePolicyWikiTables(pool);
  await ensureKnowledgeChunkTables(pool);
  await ensureKnowledgeEmbeddingTables(pool);
  await ensurePolicyGraphTables(pool);

  return {
    sourceRegulations: await countOne(pool, 'SELECT COUNT(*) AS c FROM regulations WHERE is_clause IS NULL OR is_clause = 0'),
    clauses: await countOne(pool, 'SELECT COUNT(*) AS c FROM regulations WHERE is_clause = 1'),
    knowledgeBase: await countOne(pool, 'SELECT COUNT(*) AS c FROM knowledge_base'),
    chunks: await countOne(pool, 'SELECT COUNT(*) AS c FROM knowledge_chunks'),
    wikiPages: await countOne(pool, "SELECT COUNT(*) AS c FROM policy_wiki_pages WHERE status = 'published'"),
    embeddingsReady: await countOne(pool, "SELECT COUNT(*) AS c FROM kb_embeddings WHERE status = 'ready'"),
    graphEntities: await countOne(pool, "SELECT COUNT(*) AS c FROM kb_entities WHERE status = 'active'"),
    graphRelations: await countOne(pool, 'SELECT COUNT(*) AS c FROM kb_relations'),
    graphLinks: await countOne(pool, 'SELECT COUNT(*) AS c FROM kb_chunk_entities')
  };
}

function summarizeSources(results = []) {
  const counts = new Map();
  for (const result of results) {
    const sources = result.retrievalSources || [result.retrievalSource || result.doc?.metadata?.retrievalSource || 'unknown'];
    for (const source of sources) counts.set(source, (counts.get(source) || 0) + 1);
  }
  return Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1]));
}

export async function auditKnowledgeRetrieval(query, options = {}) {
  const fused = await enrichWithKnowledgeChunks(query, [], {
    pool: options.pool,
    route: options.route || '',
    chunkLimit: Math.min(Math.max(Number(options.limit || 12), 4), 30),
    denseLimit: 12,
    graphLimit: 12,
    wikiLimit: 10
  });

  return {
    query,
    total: fused.length,
    sources: summarizeSources(fused),
    top: fused.slice(0, Number(options.top || 5)).map((result, index) => {
      const metadata = result.doc?.metadata || {};
      const graphPath = metadata.graphPath || null;
      return {
        rank: index + 1,
        id: result.doc?.id || result.id,
        title: metadata.title || result.doc?.title || metadata.parentTitle || '',
        clauseNumber: metadata.clauseNumber || '',
        retrievalSource: result.retrievalSource || metadata.retrievalSource || 'unknown',
        retrievalSources: result.retrievalSources || [result.retrievalSource || metadata.retrievalSource || 'unknown'],
        score: Number(result.hybridScore || result.score || 0),
        graphPath: graphPath ? {
          entityName: graphPath.entity?.name || '',
          entityType: graphPath.entity?.type || '',
          relationType: graphPath.relationType || '',
          hop: graphPath.hop ?? null
        } : null,
        preview: String(result.doc?.text || '').replace(/\s+/g, ' ').slice(0, 220)
      };
    })
  };
}

export function scoreKnowledgeBuildAudit(stats, retrievalAudits = []) {
  const checks = {
    hasSources: stats.sourceRegulations > 0,
    hasChunks: stats.chunks > 0,
    hasWiki: stats.wikiPages > 0,
    hasRetrievalHits: retrievalAudits.some(item => item.total > 0),
    hasEnhancedRetrieval: retrievalAudits.some(item =>
      Object.keys(item.sources || {}).some(source => /wiki|dense|graph|chunk/i.test(source))
    )
  };
  const passed = Object.values(checks).filter(Boolean).length;
  const total = Object.keys(checks).length;
  return {
    passed,
    total,
    percent: Math.round((passed / total) * 100),
    status: passed >= 4 ? 'good' : passed >= 2 ? 'partial' : 'poor',
    checks
  };
}

export async function auditKnowledgeBuild(options = {}) {
  const pool = options.pool || await getPool();
  const queries = Array.isArray(options.queries) && options.queries.length
    ? options.queries.map(q => String(q || '').trim()).filter(Boolean)
    : [...DEFAULT_KNOWLEDGE_AUDIT_QUERIES];

  const stats = await getKnowledgeBuildStats(pool);
  const retrieval = [];
  for (const query of queries.slice(0, 8)) {
    retrieval.push(await auditKnowledgeRetrieval(query, { pool, limit: options.limit || 12, top: options.top || 5 }));
  }

  return {
    stats,
    retrieval,
    score: scoreKnowledgeBuildAudit(stats, retrieval)
  };
}

export default {
  DEFAULT_KNOWLEDGE_AUDIT_QUERIES,
  getKnowledgeBuildStats,
  auditKnowledgeRetrieval,
  auditKnowledgeBuild,
  scoreKnowledgeBuildAudit
};
