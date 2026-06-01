import assert from 'node:assert/strict';
import {
  mapPlannerTagToPolicyTagId,
  ensurePolicyTagTables,
  upsertPolicyTaxonomy,
  findClauseCandidatesByTags
} from './src/services/policyTagRepository.js';

assert.equal(mapPlannerTagToPolicyTagId('computer'), 'subject-computer');
assert.equal(mapPlannerTagToPolicyTagId('open_tender_threshold'), 'threshold-open-tender-quota');
assert.equal(mapPlannerTagToPolicyTagId('method-open-tender'), 'method-open-tender');
assert.equal(mapPlannerTagToPolicyTagId('unknown'), null);

assert.equal(typeof ensurePolicyTagTables, 'function');
assert.equal(typeof upsertPolicyTaxonomy, 'function');
assert.equal(typeof findClauseCandidatesByTags, 'function');

console.log('policyTagRepository load tests passed');
