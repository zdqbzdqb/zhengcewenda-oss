import { describe, expect, test } from '@jest/globals';
import { buildProcessNodeUpdatePayload } from '../src/routes/processes.js';

describe('process node detail updates', () => {
  test('partial detail edits preserve route identity fields', () => {
    const existing = {
      id: 'it-003',
      name: '采购方式审批',
      type: 'decision',
      description: '原说明',
      required_docs: '["采购方式审批表"]',
      owner_dept: '采购部门/分管领导',
      duration_days: 3,
      regulations: null,
      sort_order: 3,
      category: 'method-invited_bidding',
      applicable_types: '["service"]',
      risk_description: '原风险',
      detailed_description: '',
      required_materials: null,
      responsible_person: '',
      output_documents: null,
      quality_standards: '',
      common_issues: null,
      tips: ''
    };

    const payload = buildProcessNodeUpdatePayload(existing, {
      name: '采购方式审批1'
    });

    expect(payload).toMatchObject({
      name: '采购方式审批1',
      type: 'decision',
      description: '原说明',
      owner_dept: '采购部门/分管领导',
      duration_days: 3,
      sort_order: 3,
      category: 'method-invited_bidding'
    });
    expect(payload.applicable_types).toBe('["service"]');
  });
});
