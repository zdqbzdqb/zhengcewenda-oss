import { randomUUID } from 'crypto';
import { splitParentChild } from './adaptiveChunker.js';

function safeJson(value) {
  return JSON.stringify(value || {});
}

function normalizeChunkText(text = '') {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function isHeadingOnly(text = '') {
  const normalized = normalizeChunkText(text);
  if (!normalized) return true;
  if (/^第[一二三四五六七八九十百千万零〇两0-9]+[编章节]\s*\S{0,20}$/.test(normalized)) return true;
  if (/^第[一二三四五六七八九十百千万零〇两0-9]+[编章节]\s+\S{1,20}$/.test(normalized) && normalized.length <= 24) return true;
  if (/^第[一二三四五六七八九十百千万零〇两0-9]+条\s*$/.test(normalized)) return true;
  if (/^(目录|附则|总则|法律责任|监督检查|政府采购方式|政府采购程序|政府采购合同)$/.test(normalized)) return true;
  return false;
}

function hasPolicySignal(text = '') {
  return /(采购|评标|评审|招标|投标|供应商|合同|验收|质疑|投诉|应当|不得|可以|必须|负责|批准|备案|公开招标|竞争性谈判|询价|单一来源|集中采购|采购人|代理机构|财政部门)/.test(text);
}

function isUsefulChunk(chunk = {}) {
  const text = normalizeChunkText(chunk.content);
  if (!text || isHeadingOnly(text)) return false;
  if (text.length >= 60) return true;
  if (/^第[一二三四五六七八九十百千万零〇两0-9]+条/.test(text) && text.length >= 15 && hasPolicySignal(text)) return true;
  if (text.length >= 30 && hasPolicySignal(text)) return true;
  return false;
}

function isUsefulParentChunk(chunk = {}) {
  const text = normalizeChunkText(chunk.content);
  if (!isUsefulChunk(chunk)) return false;
  // When a short article is already stored as a child chunk, keeping the same
  // text as a parent chunk only pollutes the knowledge-base browser.
  if (/^第[一二三四五六七八九十百千万零〇两0-9]+条/.test(text) && text.length < 100) return false;
  return true;
}

export async function ensureKnowledgeChunkTables(pool) {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS knowledge_chunks (
      id VARCHAR(36) PRIMARY KEY,
      regulation_id VARCHAR(36) NOT NULL,
      parent_regulation_id VARCHAR(36),
      parent_chunk_id VARCHAR(36),
      chunk_index INT NOT NULL DEFAULT 0,
      chunk_type VARCHAR(30) NOT NULL DEFAULT 'text',
      title VARCHAR(500),
      content LONGTEXT NOT NULL,
      context_header VARCHAR(1000),
      category VARCHAR(100),
      regulation_type VARCHAR(50) DEFAULT 'national',
      internal_level INT DEFAULT NULL,
      start_pos INT DEFAULT 0,
      end_pos INT DEFAULT 0,
      char_count INT DEFAULT 0,
      token_estimate INT DEFAULT 0,
      metadata JSON DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_regulation (regulation_id),
      INDEX idx_parent_regulation (parent_regulation_id),
      INDEX idx_parent_chunk (parent_chunk_id),
      INDEX idx_chunk_type (chunk_type),
      INDEX idx_regulation_type (regulation_type),
      INDEX idx_internal_level (internal_level),
      FULLTEXT INDEX ft_knowledge_chunks (title, content, context_header)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function toChunkRows(input, splitResult) {
  const parentIds = splitResult.parents.map(parent => isUsefulParentChunk(parent) ? randomUUID() : null);
  const rows = [];

  splitResult.parents.forEach((parent, index) => {
    if (!parentIds[index]) return;
    rows.push({
      id: parentIds[index],
      parentChunkId: null,
      chunkIndex: index,
      chunkType: 'parent_text',
      title: parent.title || input.title,
      content: parent.content,
      contextHeader: parent.contextHeader || input.title,
      startPos: parent.start || 0,
      endPos: parent.end || 0,
      charCount: parent.charCount || parent.content.length,
      tokenEstimate: parent.tokenEstimate || 0,
      metadata: {
        selectedStrategy: splitResult.selectedStrategy,
        profile: splitResult.profile,
        diagnostics: splitResult.diagnostics
      }
    });
  });

  splitResult.children.forEach((child, index) => {
    if (!isUsefulChunk(child)) return;
    rows.push({
      id: randomUUID(),
      parentChunkId: child.parentIndex >= 0 ? parentIds[child.parentIndex] : null,
      chunkIndex: index,
      chunkType: 'text',
      title: child.title || input.title,
      content: child.content,
      contextHeader: child.contextHeader || input.title,
      startPos: child.start || 0,
      endPos: child.end || 0,
      charCount: child.charCount || child.content.length,
      tokenEstimate: child.tokenEstimate || 0,
      metadata: {
        selectedStrategy: splitResult.selectedStrategy,
        parentIndex: child.parentIndex,
        profile: splitResult.profile
      }
    });
  });

  return rows;
}

export async function replaceRegulationChunks(poolOrConn, input, config = {}) {
  const splitResult = splitParentChild(input.content, config);
  const rows = toChunkRows(input, splitResult);
  const skippedChunks = splitResult.parents.length + splitResult.children.length - rows.length;

  await poolOrConn.execute('DELETE FROM knowledge_chunks WHERE regulation_id = ?', [input.regulationId]);

  for (const row of rows) {
    await poolOrConn.execute(
      `INSERT INTO knowledge_chunks
       (id, regulation_id, parent_regulation_id, parent_chunk_id, chunk_index, chunk_type,
        title, content, context_header, category, regulation_type, internal_level,
        start_pos, end_pos, char_count, token_estimate, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        input.regulationId,
        input.parentRegulationId || null,
        row.parentChunkId,
        row.chunkIndex,
        row.chunkType,
        row.title,
        row.content,
        row.contextHeader,
        input.category || null,
        input.regulationType || 'national',
        input.internalLevel || null,
        row.startPos,
        row.endPos,
        row.charCount,
        row.tokenEstimate,
        safeJson(row.metadata)
      ]
    );
  }

  return {
    selectedStrategy: splitResult.selectedStrategy,
    profile: splitResult.profile,
    diagnostics: splitResult.diagnostics,
    parentChunks: rows.filter(row => row.chunkType === 'parent_text').length,
    childChunks: rows.filter(row => row.chunkType === 'text').length,
    skippedChunks,
    totalChunks: rows.length
  };
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, match => `\\${match}`);
}

function tokenizeQuery(query = '') {
  const genericTerms = new Set([
    '规定', '办法', '管理', '采购', '政府采购', '怎么规定', '如何规定',
    '怎么处理', '如何处理', '怎么办', '怎么弄', '相关规定', '法律依据'
  ]);
  const tokens = [...new Set((String(query).match(/[A-Za-z0-9_]{2,}|[\u4e00-\u9fa5]{2,8}/g) || [])
    .map(token => token.trim())
    .filter(Boolean))];
  const expanded = [];
  const text = String(query || '');
  if (/\u7ecf\u8d39|\u9650\u989d|\u6570\u989d|\u91d1\u989d|\u9884\u7b97|\u6807\u51c6|\u62db\u6807\u9650\u989d|\u591a\u5c11\u94b1/.test(text)) {
    expanded.push(
      '\u7ecf\u8d39\u9650\u989d',
      '\u91c7\u8d2d\u9650\u989d\u6807\u51c6',
      '\u5206\u6563\u91c7\u8d2d\u9650\u989d',
      '\u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6',
      '\u9884\u7b97\u91d1\u989d',
      '\u6700\u9ad8\u9650\u4ef7',
      '\u4e07\u5143'
    );
  }
  if (/\u6d41\u7a0b|\u6b65\u9aa4|\u7a0b\u5e8f|\u529e\u7406|\u5ba1\u6279|\u5907\u6848|\u6750\u6599|\u8d44\u6599|\u8868\u683c|\u6e05\u5355/.test(text)) {
    expanded.push(
      '\u529e\u7406\u8def\u5f84',
      '\u529e\u7406\u6d41\u7a0b',
      '\u6d41\u7a0b\u6b65\u9aa4',
      '\u5ba1\u6279',
      '\u5907\u6848',
      '\u63d0\u4ea4\u6750\u6599',
      '\u8d44\u6599\u6e05\u5355',
      '\u8868\u683c'
    );
  }
  if (/\u4ef7\u683c\u865a\u9ad8|\u8ffd\u7f34|\u4f9d\u89c4|\u8c03\u67e5\u6838\u5b9e|\u5904\u7406\u6743\u9650|\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8|\u8fdd\u89c4\u5904\u7406|\u4ece\u8f7b|\u52a0\u91cd|\u62d2\u4e0d\u7f34\u4ed8|\u91cd\u5927\u635f\u5931|\u6027\u8d28\u6076\u52a3|\u95ee\u9898\u5904\u7406/.test(text)) {
    expanded.push(
      '\u4ef7\u683c\u865a\u9ad8',
      '\u95ee\u9898\u5904\u7406',
      '\u8ffd\u7f34\u6b3e\u9879',
      '\u4f9d\u89c4\u8ffd\u7f34',
      '\u91c7\u8d2d\u7ba1\u7406\u90e8\u95e8',
      '\u8c03\u67e5\u6838\u5b9e',
      '\u4f9d\u89c4\u5904\u7406',
      '\u8fdd\u89c4\u5904\u7406',
      '\u4ece\u8f7b\u5904\u7406',
      '\u52a0\u91cd\u5904\u7406',
      '\u62d2\u4e0d\u7f34\u4ed8',
      '\u91cd\u5927\u635f\u5931',
      '\u6027\u8d28\u6076\u52a3'
    );
  }
  const specificTokens = [...new Set([...tokens, ...expanded])].filter(token => !genericTerms.has(token));
  return (specificTokens.length > 0 ? specificTokens : tokens)
    .slice(0, 18);
}

function buildKeywordScoreExpression(terms) {
  const scoreParts = [];
  const scoreParams = [];
  for (const term of terms) {
    const like = `%${escapeLike(term)}%`;
    scoreParts.push(
      `(CASE WHEN title LIKE ? ESCAPE '\\\\' THEN 6 ELSE 0 END)`,
      `(CASE WHEN context_header LIKE ? ESCAPE '\\\\' THEN 4 ELSE 0 END)`,
      `(CASE WHEN content LIKE ? ESCAPE '\\\\' THEN 1 ELSE 0 END)`
    );
    scoreParams.push(like, like, like);
  }
  return {
    sql: scoreParts.join(' + '),
    params: scoreParams
  };
}

function dedupeChunkRows(rows, limit) {
  const seen = new Set();
  const deduped = [];
  for (const row of rows) {
    const key = [
      String(row.title || '').trim(),
      String(row.context_header || '').trim()
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(row);
    if (deduped.length >= limit) break;
  }
  return deduped;
}

export async function searchKnowledgeChunks(pool, query, options = {}) {
  await ensureKnowledgeChunkTables(pool);
  const limit = Math.max(1, Math.min(Number(options.limit) || 30, 100));
  const dbLimit = Math.min(limit * 4, 200);
  const terms = tokenizeQuery(query);
  if (terms.length === 0) return [];

  const whereParams = [];
  const whereParts = terms.map(term => {
    const like = `%${escapeLike(term)}%`;
    whereParams.push(like, like, like);
    return `(title LIKE ? ESCAPE '\\\\' OR content LIKE ? ESCAPE '\\\\' OR context_header LIKE ? ESCAPE '\\\\')`;
  });
  const keywordScore = buildKeywordScoreExpression(terms);

  const sql = `
    SELECT id, regulation_id, parent_regulation_id, parent_chunk_id, chunk_index, chunk_type,
           title, content, context_header, category, regulation_type, internal_level,
           char_count, token_estimate,
           (${keywordScore.sql}) AS keyword_score,
           MATCH(title, content, context_header) AGAINST (? IN NATURAL LANGUAGE MODE) AS ft_score
    FROM knowledge_chunks
    WHERE chunk_type = 'text'
      AND (${whereParts.join(' OR ')})
    ORDER BY keyword_score DESC, ft_score DESC, char_count ASC, chunk_index ASC
    LIMIT ${dbLimit}
  `;

  const [rows] = await pool.execute(sql, [...keywordScore.params, query, ...whereParams]);
  return dedupeChunkRows(rows, limit).map((row, index) => ({
    id: row.id,
    regulationId: row.regulation_id,
    parentRegulationId: row.parent_regulation_id,
    parentChunkId: row.parent_chunk_id,
    chunkIndex: row.chunk_index,
    chunkType: row.chunk_type,
    title: row.title,
    content: row.content,
    contextHeader: row.context_header,
    category: row.category,
    regulationType: row.regulation_type,
    internalLevel: row.internal_level,
    charCount: row.char_count,
    tokenEstimate: row.token_estimate,
    score: Number(row.keyword_score || 0) + Number(row.ft_score || 0) || (limit - index) / limit,
    keywordScore: Number(row.keyword_score || 0),
    fulltextScore: Number(row.ft_score || 0),
    rank: index + 1,
    source: 'knowledge_chunks'
  }));
}

export async function getChunksByIds(pool, ids = []) {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return [];
  const [rows] = await pool.execute(
    `SELECT id, regulation_id, parent_regulation_id, parent_chunk_id, chunk_index, chunk_type,
            title, content, context_header, category, regulation_type, internal_level,
            char_count, token_estimate
     FROM knowledge_chunks
     WHERE id IN (${uniqueIds.map(() => '?').join(',')})`,
    uniqueIds
  );
  return rows;
}

export default {
  ensureKnowledgeChunkTables,
  replaceRegulationChunks,
  searchKnowledgeChunks,
  getChunksByIds
};
