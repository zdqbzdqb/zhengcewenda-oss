import { getPool } from '../models/mysqlModel.js';
import { ensureKnowledgeChunkTables } from './knowledgeChunkRepository.js';
import { ensureKnowledgeEmbeddingTables, rebuildKnowledgeEmbeddings } from './embeddingRepository.js';
import { ensurePolicyGraphTables, rebuildPolicyGraph } from './policyGraphRepository.js';
import { ensurePolicyWikiTables } from './policyWikiRepository.js';
import { debouncedRefreshBM25Index } from './lawQAAgent.js';

let running = false;
let pending = false;

function shouldAutoBuildEmbeddings() {
  return process.env.KB_AUTO_REBUILD_EMBEDDINGS !== 'false';
}

function shouldAutoBuildGraph() {
  return process.env.KB_AUTO_REBUILD_GRAPH !== 'false';
}

export async function rebuildKnowledgeRetrievalIndexes(options = {}) {
  const pool = options.pool || await getPool();
  await ensurePolicyWikiTables(pool);
  await ensureKnowledgeChunkTables(pool);
  await ensureKnowledgeEmbeddingTables(pool);
  await ensurePolicyGraphTables(pool);

  const result = {
    bm25: 'triggered',
    embeddings: null,
    graph: null
  };

  debouncedRefreshBM25Index();

  if (shouldAutoBuildEmbeddings()) {
    result.embeddings = await rebuildKnowledgeEmbeddings(pool, {
      force: options.forceEmbeddings === true,
      limit: Number(options.embeddingLimit || process.env.KB_AUTO_EMBEDDING_LIMIT || 0)
    });
  } else {
    result.embeddings = { skipped: true, reason: 'KB_AUTO_REBUILD_EMBEDDINGS=false' };
  }

  if (shouldAutoBuildGraph()) {
    result.graph = await rebuildPolicyGraph(pool);
  } else {
    result.graph = { skipped: true, reason: 'KB_AUTO_REBUILD_GRAPH=false' };
  }

  return result;
}

export function scheduleKnowledgeRetrievalIndexRebuild(reason = 'import') {
  pending = true;

  setTimeout(async () => {
    if (running) return;
    running = true;
    pending = false;

    try {
      const result = await rebuildKnowledgeRetrievalIndexes();
      console.log('[KnowledgeMaintenance] retrieval indexes rebuilt:', JSON.stringify({ reason, result }));
    } catch (error) {
      console.warn('[KnowledgeMaintenance] retrieval index rebuild failed:', error?.message || error);
    } finally {
      running = false;
      if (pending) scheduleKnowledgeRetrievalIndexRebuild('pending');
    }
  }, Number(process.env.KB_AUTO_REBUILD_DELAY_MS || 1500));
}

export function getKnowledgeMaintenanceStatus() {
  return {
    running,
    pending,
    autoEmbeddings: shouldAutoBuildEmbeddings(),
    autoGraph: shouldAutoBuildGraph()
  };
}

export default {
  rebuildKnowledgeRetrievalIndexes,
  scheduleKnowledgeRetrievalIndexRebuild,
  getKnowledgeMaintenanceStatus
};
