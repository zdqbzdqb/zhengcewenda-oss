import assert from 'node:assert/strict';
import { tagPolicyClause, normalizePolicyTags } from './src/services/policyTagger.js';

const tags = tagPolicyClause({
  title: '政府采购公开招标数额标准管理办法',
  chapter: '采购方式和特殊情形',
  category: '政府采购',
  regulationType: '财政规章',
  internalLevel: '国家级',
  content: '达到公开招标数额标准的货物、服务项目应当采用公开招标方式。因紧急情况需要采用单一来源采购的，应当履行审批和公示程序。'
});

const ids = tags.map(tag => tag.tagId);
assert.ok(ids.includes('domain-government-procurement'));
assert.ok(ids.includes('method-open-tender'));
assert.ok(ids.includes('method-single-source'));
assert.ok(ids.includes('subject-goods'));
assert.ok(ids.includes('subject-services'));
assert.ok(ids.includes('threshold-open-tender-quota'));
assert.ok(ids.includes('scenario-emergency'));
assert.ok(ids.includes('function-procedure'));
assert.ok(ids.includes('function-obligation'));

for (const tag of tags) {
  assert.equal(typeof tag.tagId, 'string');
  assert.equal(typeof tag.dimension, 'string');
  assert.equal(typeof tag.label, 'string');
  assert.equal(typeof tag.confidence, 'number');
  assert.ok(tag.confidence >= 0 && tag.confidence <= 1);
  assert.equal(typeof tag.source, 'string');
  assert.ok(Array.isArray(tag.evidence));
}

const normalized = normalizePolicyTags([
  { tagId: 'method-open-tender', confidence: 0.4, source: 'manual' },
  { tagId: 'method-open-tender', confidence: 0.9, source: 'keyword' },
  { tagId: 'unknown', confidence: 1 }
]);

assert.equal(normalized.length, 1);
assert.equal(normalized[0].tagId, 'method-open-tender');
assert.equal(normalized[0].confidence, 0.9);

console.log('policyTagger smoke tests passed');
