import { getPool } from '../models/mysqlModel.js';
import { searchDenseKnowledge } from './embeddingRepository.js';
import { getChunksByIds, searchKnowledgeChunks } from './knowledgeChunkRepository.js';
import { searchPolicyGraph } from './policyGraphRepository.js';
import { searchPolicyWikiPages } from './policyWikiRepository.js';

function rankMap(results, idFn) {
  const map = new Map();
  results.forEach((item, index) => {
    const id = idFn(item);
    if (id && !map.has(id)) map.set(id, index + 1);
  });
  return map;
}

function resultKey(result) {
  if (result?.doc?.metadata?.retrievalSource === 'policy_wiki') {
    return `wiki:${result.doc.metadata.pageSlug || result.doc.id}`;
  }
  if (result?.doc?.metadata?.retrievalSource === 'knowledge_chunks') {
    return `chunk-parent:${result.doc.metadata.parentChunkId || result.doc.metadata.chunkId || result.doc.id}`;
  }
  if (result?.doc?.id) return `clause:${result.doc.id}`;
  if (result?.id) return `chunk:${result.id}`;
  return null;
}

function toCamelChunk(row) {
  if (!row) return null;
  return {
    id: row.id,
    regulationId: row.regulationId || row.regulation_id,
    parentRegulationId: row.parentRegulationId || row.parent_regulation_id,
    parentChunkId: row.parentChunkId || row.parent_chunk_id,
    chunkIndex: row.chunkIndex ?? row.chunk_index,
    chunkType: row.chunkType || row.chunk_type,
    title: row.title,
    content: row.content,
    contextHeader: row.contextHeader || row.context_header,
    category: row.category,
    regulationType: row.regulationType || row.regulation_type,
    internalLevel: row.internalLevel ?? row.internal_level,
    charCount: row.charCount ?? row.char_count,
    tokenEstimate: row.tokenEstimate ?? row.token_estimate,
    score: row.score,
    rank: row.rank,
    graphPath: row.graphPath || row.graph_path || null
  };
}

function toPolicyResult(rawChunk, rawParentChunkMap) {
  const chunk = toCamelChunk(rawChunk);
  if (!chunk) return null;
  const parent = chunk.parentChunkId ? rawParentChunkMap.get(chunk.parentChunkId) : null;
  const contextText = parent?.content || chunk.content;
  const contextHeader = chunk.contextHeader || parent?.contextHeader || chunk.title || '';

  return {
    doc: {
      id: chunk.id,
      text: contextText,
      metadata: {
        title: contextHeader || chunk.title || 'Knowledge chunk',
        parentTitle: chunk.title || contextHeader || 'Knowledge base content',
        clauseNumber: `Chunk ${Number(chunk.chunkIndex || 0) + 1}`,
        chapter: contextHeader,
        parentId: chunk.regulationId,
        regulationType: chunk.regulationType,
        internalLevel: chunk.internalLevel,
        retrievalSource: 'knowledge_chunks',
        chunkId: chunk.id,
        parentChunkId: chunk.parentChunkId || null,
        graphPath: chunk.graphPath || null
      }
    },
    score: chunk.score || 0,
    hybridScore: chunk.score || 0,
    rank: chunk.rank || 0,
    retrievalSource: 'knowledge_chunks'
  };
}

function toWikiResult(page) {
  if (!page) return null;
  return {
    doc: {
      id: page.id,
      text: `${page.summary || ''}\n\n${page.content || ''}`.trim(),
      metadata: {
        title: page.title,
        parentTitle: page.title,
        clauseNumber: page.pageType === 'article_explain'
          ? 'Wiki条目'
          : page.pageType === 'scenario'
            ? 'Wiki场景'
            : page.pageType === 'topic'
              ? 'Wiki主题'
              : 'Wiki页面',
        chapter: page.pageType,
        parentId: page.sourceRegulationId,
        pageType: page.pageType,
        pageSlug: page.slug,
        sourceRefs: page.sourceRefs || [],
        graphPath: page.graphPath || null,
        retrievalSource: 'policy_wiki'
      }
    },
    score: page.score || 0,
    hybridScore: page.score || 0,
    rank: page.rank || 0,
    retrievalSource: 'policy_wiki'
  };
}

function focusedWikiQueries(query = '') {
  const text = String(query || '');
  const queries = [];
  if (/\u7ecf\u8d39|\u9650\u989d|\u6570\u989d|\u91d1\u989d|\u9884\u7b97|\u6807\u51c6|\u62db\u6807\u9650\u989d|\u591a\u5c11\u94b1/.test(text)) {
    queries.push('\u7ecf\u8d39\u9650\u989d \u91c7\u8d2d\u9650\u989d\u6807\u51c6 \u5206\u6563\u91c7\u8d2d\u9650\u989d \u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6 \u9884\u7b97\u91d1\u989d \u4e07\u5143');
  }
  if (/\u6d41\u7a0b|\u6b65\u9aa4|\u7a0b\u5e8f|\u529e\u7406|\u5ba1\u6279|\u5907\u6848|\u6750\u6599|\u8d44\u6599|\u8868\u683c|\u6e05\u5355/.test(text)) {
    queries.push('\u529e\u7406\u8def\u5f84 \u529e\u7406\u6d41\u7a0b \u6d41\u7a0b\u6b65\u9aa4 \u5ba1\u6279 \u5907\u6848 \u63d0\u4ea4\u6750\u6599 \u8d44\u6599\u6e05\u5355 \u8868\u683c');
  }
  if (/应急|紧急|不可预见/.test(text)) {
    queries.push('应急采购 紧急采购 不可预见 紧急情况 不能满足用户紧急需要');
  }
  if (/评审|评标|专家|身体不适|健康|离场|缺席/.test(text)) {
    queries.push('评审 评标 专家 身体不适 健康等特殊原因 补足 停止评标 重新组建评标委员会');
  }
  if (/(中标|成交|公示|公告|异议|质疑|投诉|举报|反馈)/.test(text)) {
    queries.push('中标 成交 结果公告 公示期 异议 质疑 投诉 举报 处理');
    queries.push('中标成交结果 使权益受到损害 七个工作日 书面质疑');
    queries.push('单一来源采购方式公示 异议 公示期 书面意见 补充论证');
  }
  if (/\u4ef7\u683c\u865a\u9ad8|\u8ffd\u7f34|\u4f9d\u89c4|\u8c03\u67e5\u6838\u5b9e|\u5904\u7406\u6743\u9650|\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8|\u8fdd\u89c4\u5904\u7406|\u4ece\u8f7b|\u52a0\u91cd|\u62d2\u4e0d\u7f34\u4ed8|\u91cd\u5927\u635f\u5931|\u6027\u8d28\u6076\u52a3|\u95ee\u9898\u5904\u7406/.test(text)) {
    queries.push('\u4ef7\u683c\u865a\u9ad8 \u95ee\u9898\u5904\u7406 \u8ffd\u7f34\u6b3e\u9879 \u4f9d\u89c4\u8ffd\u7f34');
    queries.push('\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8 \u8c03\u67e5\u6838\u5b9e \u4f9d\u89c4\u5904\u7406');
    queries.push('\u8fdd\u89c4\u5904\u7406 \u4ece\u8f7b\u5904\u7406 \u52a0\u91cd\u5904\u7406 \u62d2\u4e0d\u7f34\u4ed8 \u91cd\u5927\u635f\u5931 \u6027\u8d28\u6076\u52a3');
  }
  return queries;
}

function fuseRankedResults({ bm25Results = [], chunkResults = [], rrfK = 60, bm25Weight = 0.85, chunkWeight = 1.15 }) {
  if (!chunkResults.length) return bm25Results;
  if (!bm25Results.length) return chunkResults;

  const bm25Ranks = rankMap(bm25Results, resultKey);
  const chunkRanks = rankMap(chunkResults, resultKey);
  const merged = new Map();

  for (const item of bm25Results) {
    const key = resultKey(item);
    if (key) merged.set(key, { ...item, retrievalSources: ['bm25'] });
  }
  for (const item of chunkResults) {
    const key = resultKey(item);
    if (!key) continue;
    if (!merged.has(key)) {
      merged.set(key, { ...item, retrievalSources: [item.retrievalSource || 'knowledge_chunks'] });
    } else {
      const current = merged.get(key);
      current.retrievalSources = [...new Set([...(current.retrievalSources || []), item.retrievalSource || 'knowledge_chunks'])];
      if ((item.score || 0) > (current.score || 0)) current.score = item.score;
    }
  }

  return [...merged.entries()]
    .map(([key, item]) => {
      let rrfScore = 0;
      const bm25Rank = bm25Ranks.get(key);
      const chunkRank = chunkRanks.get(key);
      if (bm25Rank) rrfScore += bm25Weight / (rrfK + bm25Rank);
      if (chunkRank) rrfScore += chunkWeight / (rrfK + chunkRank);
      return {
        ...item,
        hybridScore: rrfScore || item.hybridScore || item.score || 0,
        rrfScore,
        retrievalSources: item.retrievalSources || []
      };
    })
    .sort((a, b) => (b.hybridScore || 0) - (a.hybridScore || 0));
}

export async function enrichWithKnowledgeChunks(query, bm25Results = [], options = {}) {
  if (process.env.ENABLE_KNOWLEDGE_CHUNK_RETRIEVAL === 'false') return bm25Results;

  try {
    const pool = options.pool || await getPool();
    const route = String(options.route || '');
    const graphDisabledRoutes = new Set([
      'method_decision',
      'process_guidance',
      'policy_lookup',
      'materials'
    ]);
    const enableGraph = options.enableGraph !== undefined
      ? Boolean(options.enableGraph)
      : !graphDisabledRoutes.has(route);
    const wikiRows = await searchPolicyWikiPages(pool, query, {
      limit: options.wikiLimit || Math.min(options.chunkLimit || 30, 10),
      route
    });
    for (const focusedQuery of focusedWikiQueries(query)) {
      const focusedRows = await searchPolicyWikiPages(pool, focusedQuery, {
        limit: 5,
        route
      });
      wikiRows.push(...focusedRows);
    }
    const denseRows = await searchDenseKnowledge(pool, query, {
      limit: options.denseLimit || Math.min(options.chunkLimit || 30, 12)
    });
    const graphRows = enableGraph
      ? await searchPolicyGraph(pool, query, {
          limit: options.graphLimit || Math.min(options.chunkLimit || 30, 12),
          route
        })
      : [];
    const chunkRows = await searchKnowledgeChunks(pool, query, {
      limit: options.chunkLimit || 30
    });
    if (!chunkRows.length && !wikiRows.length && !denseRows.length && !graphRows.length) return bm25Results;

    const wikiResults = wikiRows
      .map(toWikiResult)
      .filter(result => result?.doc?.text);
    const denseWikiResults = denseRows
      .filter(row => row.source === 'policy_wiki_dense')
      .map(toWikiResult)
      .filter(result => result?.doc?.text)
      .map(result => ({ ...result, retrievalSource: 'dense_policy_wiki' }));
    const graphWikiResults = graphRows
      .filter(row => row.source === 'policy_wiki_graph')
      .map(toWikiResult)
      .filter(result => result?.doc?.text)
      .map(result => ({ ...result, retrievalSource: 'graph_policy_wiki' }));
    const parentIds = [...new Set(chunkRows.map(row => row.parentChunkId).filter(Boolean))];
    const denseChunkRows = denseRows.filter(row => row.source === 'knowledge_chunk_dense');
    const graphChunkRows = graphRows.filter(row => row.source === 'knowledge_chunk_graph');
    const denseParentIds = denseChunkRows.map(row => row.parentChunkId).filter(Boolean);
    const graphParentIds = graphChunkRows.map(row => row.parentChunkId).filter(Boolean);
    const parentRows = await getChunksByIds(pool, [...new Set([...parentIds, ...denseParentIds, ...graphParentIds])]);
    const parentChunkMap = new Map(parentRows.map(row => [row.id, toCamelChunk(row)]));
    const chunkResults = chunkRows
      .map(row => toPolicyResult(row, parentChunkMap))
      .filter(result => result?.doc?.text);
    const denseChunkResults = denseChunkRows
      .map(row => toPolicyResult(row, parentChunkMap))
      .filter(result => result?.doc?.text)
      .map(result => ({ ...result, retrievalSource: 'dense_knowledge_chunks' }));
    const graphChunkResults = graphChunkRows
      .map(row => toPolicyResult(row, parentChunkMap))
      .filter(result => result?.doc?.text)
      .map(result => ({ ...result, retrievalSource: 'graph_knowledge_chunks' }));

    const fused = fuseRankedResults({
      bm25Results,
      chunkResults: [
        ...graphWikiResults,
        ...denseWikiResults,
        ...wikiResults,
        ...graphChunkResults,
        ...denseChunkResults,
        ...chunkResults
      ],
      rrfK: Number(options.rrfK || process.env.KB_RRF_K || 60),
      bm25Weight: Number(options.bm25Weight || process.env.KB_RRF_BM25_WEIGHT || 0.85),
      chunkWeight: Number(options.chunkWeight || process.env.KB_RRF_CHUNK_WEIGHT || 1.15)
    });

    console.log('[HybridRetriever] fused evidence:', JSON.stringify({
      bm25: bm25Results.length,
      dense: denseRows.length,
      graph: graphRows.length,
      wiki: wikiResults.length,
      chunks: chunkResults.length,
      fused: fused.length,
      topSources: fused.slice(0, 5).map(item => item.retrievalSources || [item.retrievalSource || 'bm25'])
    }));
    return fused;
  } catch (error) {
    console.warn('[HybridRetriever] knowledge chunk retrieval skipped:', error.message);
    return bm25Results;
  }
}

export default {
  enrichWithKnowledgeChunks
};
