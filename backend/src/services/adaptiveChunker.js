const DEFAULT_SEPARATORS = ['\n\n', '\n', '\u3002', '\uff1b', ';', '\uff0c', ','];
const CJK_NUMERAL = '\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u96f6\u3007\u4e24';
const LAW_HEADING_RE = new RegExp(`^\u7b2c[${CJK_NUMERAL}0-9]+[\u7f16\u7ae0\u8282\u6761]\\s*\\S*`);
const LAW_PARENT_HEADING_RE = new RegExp(`^\u7b2c[${CJK_NUMERAL}0-9]+[\u7f16\u7ae0\u8282]\\s*\\S*`);
const LAW_ARTICLE_RE = new RegExp(`^\u7b2c[${CJK_NUMERAL}0-9]+\u6761\\s*\\S*`);
const NUMBERED_HEADING_RE = new RegExp(`^(\\d+|[${CJK_NUMERAL}]+)[.\\u3001]\\s*\\S+`);

const DEFAULT_CONFIG = Object.freeze({
  strategy: 'auto',
  chunkSize: 900,
  chunkOverlap: 120,
  enableParentChild: true,
  parentChunkSize: 3600,
  childChunkSize: 520,
  childChunkOverlap: 80,
  maxChunks: 2000
});

function normalizeText(text = '') {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function clampNumber(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(Math.trunc(parsed), max));
}

export function normalizeChunkConfig(config = {}) {
  return {
    strategy: ['auto', 'heading', 'heuristic', 'recursive'].includes(config.strategy)
      ? config.strategy
      : DEFAULT_CONFIG.strategy,
    chunkSize: clampNumber(config.chunkSize, DEFAULT_CONFIG.chunkSize, 100, 8000),
    chunkOverlap: clampNumber(config.chunkOverlap, DEFAULT_CONFIG.chunkOverlap, 0, 1200),
    enableParentChild: config.enableParentChild !== false,
    parentChunkSize: clampNumber(config.parentChunkSize, DEFAULT_CONFIG.parentChunkSize, 512, 12000),
    childChunkSize: clampNumber(config.childChunkSize, DEFAULT_CONFIG.childChunkSize, 80, 4096),
    childChunkOverlap: clampNumber(config.childChunkOverlap, DEFAULT_CONFIG.childChunkOverlap, 0, 800),
    maxChunks: clampNumber(config.maxChunks, DEFAULT_CONFIG.maxChunks, 1, 10000),
    separators: Array.isArray(config.separators) && config.separators.length
      ? config.separators.map(String)
      : DEFAULT_SEPARATORS
  };
}

export function estimateTokens(text = '') {
  const cjk = (String(text).match(/[\u4e00-\u9fff]/g) || []).length;
  const asciiWords = (String(text).match(/[A-Za-z0-9_]+/g) || []).length;
  return Math.max(1, Math.ceil(cjk * 0.65 + asciiWords * 1.25));
}

export function profileDocument(text = '') {
  const normalized = normalizeText(text);
  const lines = normalized.split('\n');
  const markdownHeadings = lines.filter(line => /^#{1,6}\s+\S/.test(line.trim())).length;
  const lawChapters = lines.filter(line => LAW_PARENT_HEADING_RE.test(line.trim())).length;
  const lawArticles = lines.filter(line => LAW_ARTICLE_RE.test(line.trim())).length;
  const numberedHeadings = lines.filter(line => NUMBERED_HEADING_RE.test(line.trim())).length;
  const visualSeparators = lines.filter(line => /^[-=*_]{3,}$/.test(line.trim())).length;
  const formFeeds = (normalized.match(/\f/g) || []).length;
  const nonEmptyLines = lines.filter(line => line.trim()).length;

  return {
    charCount: normalized.length,
    lineCount: lines.length,
    nonEmptyLines,
    markdownHeadings,
    lawChapters,
    lawArticles,
    numberedHeadings,
    visualSeparators,
    formFeeds,
    avgLineLength: nonEmptyLines ? Math.round(normalized.length / nonEmptyLines) : 0,
    hasLegalStructure: lawArticles >= 2 || lawChapters >= 1,
    hasMarkdownStructure: markdownHeadings >= 2,
    hasHeuristicStructure: formFeeds > 0 || numberedHeadings >= 3 || visualSeparators > 0
  };
}

function makeChunk({ content, start, end, contextHeader = '', title = '', strategy }) {
  const clean = normalizeText(content);
  return {
    title,
    content: clean,
    contextHeader,
    start,
    end,
    charCount: clean.length,
    tokenEstimate: estimateTokens(clean),
    strategy
  };
}

function applyWindowOverlap(chunks, overlap) {
  if (!overlap || chunks.length <= 1) return chunks;
  return chunks.map((chunk, index) => {
    if (index === 0) return chunk;
    const previous = chunks[index - 1];
    const prefix = previous.content.slice(Math.max(0, previous.content.length - overlap));
    const content = normalizeText(`${prefix}\n${chunk.content}`);
    return {
      ...chunk,
      content,
      charCount: content.length,
      tokenEstimate: estimateTokens(content)
    };
  });
}

function splitByRecursive(text, config, contextHeader = '', baseStart = 0) {
  const normalized = normalizeText(text);
  const maxSize = config.chunkSize;
  const separators = config.separators || DEFAULT_SEPARATORS;

  function splitPiece(piece, offset, separatorIndex) {
    if (piece.length <= maxSize) {
      return [makeChunk({
        content: piece,
        start: baseStart + offset,
        end: baseStart + offset + piece.length,
        contextHeader,
        strategy: 'recursive'
      })];
    }

    const separator = separators[separatorIndex];
    if (!separator) {
      const forced = [];
      let cursor = 0;
      const step = Math.max(1, maxSize - config.chunkOverlap);
      while (cursor < piece.length) {
        const part = piece.slice(cursor, cursor + maxSize);
        forced.push(makeChunk({
          content: part,
          start: baseStart + offset + cursor,
          end: baseStart + offset + cursor + part.length,
          contextHeader,
          strategy: 'recursive'
        }));
        cursor += step;
      }
      return forced;
    }

    const parts = piece.split(separator);
    if (parts.length === 1) return splitPiece(piece, offset, separatorIndex + 1);

    const chunks = [];
    let buffer = '';
    let bufferStart = offset;
    let localOffset = offset;

    for (const rawPart of parts) {
      const part = rawPart + separator;
      if (!buffer) bufferStart = localOffset;
      if ((buffer + part).length > maxSize && buffer) {
        chunks.push(...splitPiece(buffer, bufferStart, separatorIndex + 1));
        buffer = part;
        bufferStart = localOffset;
      } else {
        buffer += part;
      }
      localOffset += part.length;
    }

    if (buffer.trim()) chunks.push(...splitPiece(buffer, bufferStart, separatorIndex + 1));
    return chunks;
  }

  return applyWindowOverlap(splitPiece(normalized, 0, 0), config.chunkOverlap);
}

function findStructureMatches(text, pattern) {
  const matches = [];
  let match;
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  while ((match = regex.exec(text)) !== null) {
    matches.push({
      index: match.index,
      text: match[0].trim(),
      title: (match[1] || match[0]).trim()
    });
  }
  return matches;
}

function splitByMatches(text, matches, config, strategy) {
  if (matches.length === 0) return [];
  const chunks = [];
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const start = current.index;
    const end = next ? next.index : text.length;
    const raw = text.slice(start, end);
    const title = current.title || current.text;
    const contextHeader = title.slice(0, 120);
    if (raw.length > config.chunkSize * 1.4) {
      chunks.push(...splitByRecursive(raw, { ...config, chunkOverlap: Math.min(config.chunkOverlap, 80) }, contextHeader, start));
    } else {
      chunks.push(makeChunk({ content: raw, start, end, contextHeader, title, strategy }));
    }
  }
  return chunks.filter(chunk => chunk.content.length > 0);
}

function splitByHeading(text, config, profile) {
  if (profile.hasMarkdownStructure) {
    return splitByMatches(text, findStructureMatches(text, /^#{1,6}\s+(.+)$/gm), config, 'heading');
  }
  if (profile.hasLegalStructure) {
    const chapterOrArticle = new RegExp(`^\u7b2c[${CJK_NUMERAL}0-9]+[\u7f16\u7ae0\u8282\u6761]\\s*[^\\n]*`, 'gm');
    return splitByMatches(text, findStructureMatches(text, chapterOrArticle), config, 'heading');
  }
  return [];
}

function splitByLegalParentHeading(text, config) {
  const chapterOrSection = new RegExp(`^\u7b2c[${CJK_NUMERAL}0-9]+[\u7f16\u7ae0\u8282]\\s*[^\\n]*`, 'gm');
  return splitByMatches(text, findStructureMatches(text, chapterOrSection), config, 'legal_parent_heading');
}

function splitByHeuristic(text, config) {
  const pattern = new RegExp(`^(\\f|[-=*_]{3,}|\u7b2c[${CJK_NUMERAL}0-9]+[\u7f16\u7ae0\u8282\u6761]\\s*[^\\n]*|[${CJK_NUMERAL}0-9]+[.\\u3001]\\s*[^\\n]{2,80})$`, 'gm');
  return splitByMatches(text, findStructureMatches(text, pattern), config, 'heuristic');
}

function validateChunks(chunks, textLength) {
  if (!chunks.length) return { ok: false, reason: 'no_chunks' };
  const tiny = chunks.filter(chunk => chunk.content.length < 40).length;
  if (chunks.length > 20 && tiny / chunks.length > 0.35) return { ok: false, reason: 'too_many_tiny_chunks' };
  if (chunks.length > Math.max(1000, textLength / 80)) return { ok: false, reason: 'too_many_chunks' };
  return { ok: true };
}

export function splitAdaptive(text = '', config = {}) {
  const normalized = normalizeText(text);
  const cfg = normalizeChunkConfig(config);
  const profile = profileDocument(normalized);
  const diagnostics = [];

  const candidates = cfg.strategy === 'auto'
    ? [
        profile.hasMarkdownStructure || profile.hasLegalStructure ? 'heading' : null,
        profile.hasHeuristicStructure ? 'heuristic' : null,
        'recursive'
      ].filter(Boolean)
    : [cfg.strategy];

  for (const strategy of candidates) {
    let chunks = [];
    if (strategy === 'heading') chunks = splitByHeading(normalized, cfg, profile);
    if (strategy === 'heuristic') chunks = splitByHeuristic(normalized, cfg);
    if (strategy === 'recursive') chunks = splitByRecursive(normalized, cfg);

    const validation = validateChunks(chunks, normalized.length);
    diagnostics.push({ strategy, count: chunks.length, validation });
    if (validation.ok) {
      return {
        selectedStrategy: strategy,
        profile,
        diagnostics,
        chunks: chunks.slice(0, cfg.maxChunks)
      };
    }
  }

  const chunks = splitByRecursive(normalized, cfg);
  return {
    selectedStrategy: 'recursive',
    profile,
    diagnostics,
    chunks: chunks.slice(0, cfg.maxChunks)
  };
}

export function splitParentChild(text = '', config = {}) {
  const cfg = normalizeChunkConfig(config);
  if (!cfg.enableParentChild) {
    const flat = splitAdaptive(text, cfg);
    return {
      ...flat,
      parents: [],
      children: flat.chunks.map((chunk, index) => ({ ...chunk, parentIndex: -1, chunkIndex: index }))
    };
  }

  const normalized = normalizeText(text);
  const profile = profileDocument(normalized);
  let parentResult = null;
  if (cfg.strategy === 'auto' && profile.hasLegalStructure && profile.lawChapters > 0) {
    const parentChunks = splitByLegalParentHeading(normalized, {
      ...cfg,
      chunkSize: cfg.parentChunkSize,
      chunkOverlap: Math.min(cfg.chunkOverlap, 180)
    });
    const validation = validateChunks(parentChunks, normalized.length);
    if (validation.ok) {
      parentResult = {
        selectedStrategy: 'legal_parent_heading',
        profile,
        diagnostics: [{ strategy: 'legal_parent_heading', count: parentChunks.length, validation }],
        chunks: parentChunks.slice(0, cfg.maxChunks)
      };
    }
  }

  if (!parentResult) {
    parentResult = splitAdaptive(normalized, {
      ...cfg,
      chunkSize: cfg.parentChunkSize,
      chunkOverlap: Math.min(cfg.chunkOverlap, 180)
    });
  }

  const children = [];
  parentResult.chunks.forEach((parent, parentIndex) => {
    const childResult = splitAdaptive(parent.content, {
      ...cfg,
      strategy: 'recursive',
      chunkSize: cfg.childChunkSize,
      chunkOverlap: cfg.childChunkOverlap,
      enableParentChild: false
    });

    for (const child of childResult.chunks) {
      children.push({
        ...child,
        contextHeader: [parent.contextHeader, child.contextHeader].filter(Boolean).join(' > '),
        start: parent.start + child.start,
        end: parent.start + child.end,
        parentIndex,
        chunkIndex: children.length
      });
    }
  });

  return {
    selectedStrategy: parentResult.selectedStrategy,
    profile: parentResult.profile,
    diagnostics: parentResult.diagnostics,
    parents: parentResult.chunks.map((chunk, index) => ({ ...chunk, parentIndex: index })),
    children: children.slice(0, cfg.maxChunks)
  };
}

export default {
  normalizeChunkConfig,
  estimateTokens,
  profileDocument,
  splitAdaptive,
  splitParentChild
};
