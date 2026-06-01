import { describe, expect, test } from '@jest/globals';
import {
  __officeCliTestUtils,
  extractDocxWithOfficeCli
} from '../src/services/officeCliExtractor.js';

describe('OfficeCLI DOCX extractor', () => {
  test('uses OfficeCLI annotated output when available', async () => {
    const text = await extractDocxWithOfficeCli('policy.docx', {
      runOfficeCli: async (_command, args) => {
        expect(args).toEqual(['view', 'policy.docx', 'annotated', '--json']);
        return '第一章 总则\n\n【表格1】\n限额标准 100万元';
      }
    });

    expect(text).toContain('第一章 总则');
    expect(text).toContain('限额标准 100万元');
  });

  test('normalizes structured JSON output into searchable text', async () => {
    const text = __officeCliTestUtils.normalizeStructuredOutput(JSON.stringify({
      document: [
        { tag: 'heading', text: '价格虚高问题处理' },
        {
          tag: 'table',
          rows: [
            [{ text: '情形' }, { text: '处理方式' }],
            [{ text: '拒不缴付' }, { text: '加重处理' }]
          ]
        }
      ]
    }));

    expect(text).toContain('价格虚高问题处理');
    expect(text).toContain('拒不缴付');
    expect(text).toContain('加重处理');
  });

  test('falls back across OfficeCLI view modes before failing', async () => {
    const calls = [];
    const text = await extractDocxWithOfficeCli('policy.docx', {
      runOfficeCli: async (_command, args) => {
        calls.push(args.join(' '));
        if (calls.length === 1) throw new Error('json unsupported');
        return '结构化法规正文内容，超过二十个字，足够进入后续知识库构建流程。';
      }
    });

    expect(calls).toEqual([
      'view policy.docx annotated --json',
      'view policy.docx annotated'
    ]);
    expect(text).toContain('结构化法规正文内容');
  });

  test('silently skips when OfficeCLI command is unavailable', async () => {
    const text = await extractDocxWithOfficeCli('policy.docx', {
      command: 'missing-officecli-for-test',
      runOfficeCli: async () => {
        const error = new Error('spawn missing-officecli-for-test ENOENT');
        error.code = 'ENOENT';
        throw error;
      }
    });

    expect(text).toBe('');
  });
});
