import assert from 'assert';
import { profileDocument, splitAdaptive, splitParentChild } from './src/services/adaptiveChunker.js';

const lawText = [
  '第一章 总则',
  '第一条 为规范采购活动，制定本办法。',
  '第二条 采购人应当依法开展采购活动。',
  '第二章 采购方式',
  '第三条 达到公开招标数额标准的，应当采用公开招标。',
  '第四条 未达到公开招标数额标准的，可以依法采用非招标采购方式。'
].join('\n');

const profile = profileDocument(lawText);
assert.equal(profile.hasLegalStructure, true);
assert.equal(profile.lawArticles, 4);

const adaptive = splitAdaptive(lawText, { strategy: 'auto', chunkSize: 160 });
assert.equal(adaptive.selectedStrategy, 'heading');
assert.ok(adaptive.chunks.length >= 4);

const parentChild = splitParentChild(lawText, {
  enableParentChild: true,
  parentChunkSize: 180,
  childChunkSize: 80,
  childChunkOverlap: 10
});
assert.ok(parentChild.parents.length > 0);
assert.ok(parentChild.children.length > 0);
assert.ok(parentChild.children.every(chunk => typeof chunk.parentIndex === 'number'));

const plainText = '采购需求应当完整明确。'.repeat(120);
const fallback = splitAdaptive(plainText, { strategy: 'auto', chunkSize: 120, chunkOverlap: 20 });
assert.equal(fallback.selectedStrategy, 'recursive');
assert.ok(fallback.chunks.length > 1);

console.log('adaptiveChunker smoke tests passed');
