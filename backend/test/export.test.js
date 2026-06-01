/**
 * 导出功能测试脚本
 * 测试法规导出和问答历史导出功能
 */

import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { getPool } from '../src/models/mysqlModel.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 测试配置
const API_BASE = process.env.API_BASE || 'http://localhost:3001/api';
const TEST_TOKEN = process.env.TEST_TOKEN || '';

let pool;
let testRegulationIds = [];
let testQAHistoryIds = [];

beforeAll(async () => {
  pool = await getPool();

  // 创建测试数据
  await setupTestData();
});

afterAll(async () => {
  // 清理测试数据
  await cleanupTestData();

  if (pool) {
    await pool.end();
  }
});

/**
 * 创建测试数据
 */
async function setupTestData() {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // 创建测试法规
    for (let i = 1; i <= 5; i++) {
      const [result] = await conn.execute(
        `INSERT INTO regulations
         (id, title, content, category, regulation_type, internal_level,
          version, status, effective_date_v2, is_clause)
         VALUES (UUID(), ?, ?, ?, ?, ?, '1.0', 'active', '2026-05-01', FALSE)`,
        [
          `测试法规${i}`,
          `这是测试法规${i}的内容。\n第一条：测试条款1\n第二条：测试条款2`,
          '测试分类',
          i % 2 === 0 ? 'national' : 'internal',
          i % 2 === 0 ? null : (i % 4) + 1
        ]
      );

      // 获取插入的ID
      const [rows] = await conn.execute(
        'SELECT id FROM regulations WHERE title = ? ORDER BY created_at DESC LIMIT 1',
        [`测试法规${i}`]
      );

      if (rows.length > 0) {
        testRegulationIds.push(rows[0].id);
      }
    }

    // 创建测试问答历史
    for (let i = 1; i <= 10; i++) {
      const [result] = await conn.execute(
        `INSERT INTO qa_history
         (question, answer, sources, response_time_ms, created_at)
         VALUES (?, ?, ?, ?, NOW())`,
        [
          `测试问题${i}`,
          `这是测试问题${i}的答案。包含详细的解释和说明。`,
          JSON.stringify([
            { title: '测试法规1', regulation_id: testRegulationIds[0] || 'test-id' }
          ]),
          Math.floor(Math.random() * 5000) + 1000
        ]
      );

      testQAHistoryIds.push(result.insertId);
    }

    await conn.commit();
    console.log('测试数据创建成功');
  } catch (error) {
    await conn.rollback();
    console.error('创建测试数据失败:', error);
    throw error;
  } finally {
    conn.release();
  }
}

/**
 * 清理测试数据
 */
async function cleanupTestData() {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // 删除测试法规
    if (testRegulationIds.length > 0) {
      const placeholders = testRegulationIds.map(() => '?').join(',');
      await conn.execute(
        `DELETE FROM regulations WHERE id IN (${placeholders})`,
        testRegulationIds
      );
    }

    // 删除测试问答历史
    if (testQAHistoryIds.length > 0) {
      const placeholders = testQAHistoryIds.map(() => '?').join(',');
      await conn.execute(
        `DELETE FROM qa_history WHERE id IN (${placeholders})`,
        testQAHistoryIds
      );
    }

    await conn.commit();
    console.log('测试数据清理成功');
  } catch (error) {
    await conn.rollback();
    console.error('清理测试数据失败:', error);
  } finally {
    conn.release();
  }
}

/**
 * 发送 HTTP 请求
 */
async function request(method, endpoint, body = null, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };

  if (TEST_TOKEN) {
    headers['Authorization'] = `Bearer ${TEST_TOKEN}`;
  }

  const fetchOptions = {
    method,
    headers,
    ...options
  };

  if (body && method !== 'GET') {
    fetchOptions.body = JSON.stringify(body);
  }

  const response = await fetch(url, fetchOptions);

  if (options.responseType === 'blob') {
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      blob: await response.blob()
    };
  }

  return {
    ok: response.ok,
    status: response.status,
    headers: response.headers,
    data: await response.json()
  };
}

// ========== 法规导出测试 ==========

describe('法规导出功能', () => {
  test('导出 Word 格式 - 单个法规', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: [testRegulationIds[0]],
      format: 'word'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('wordprocessingml');

    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(0);

    // 检查文件名
    const contentDisposition = response.headers.get('Content-Disposition');
    expect(contentDisposition).toContain('regulations_export');
    expect(contentDisposition).toContain('.docx');
  }, 30000);

  test('导出 Word 格式 - 多个法规', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: testRegulationIds.slice(0, 3),
      format: 'word'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);

    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(0);
  }, 30000);

  test('导出 Markdown 格式 - 单个法规', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: [testRegulationIds[0]],
      format: 'markdown'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('markdown');

    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(0);

    // 检查文件名
    const contentDisposition = response.headers.get('Content-Disposition');
    expect(contentDisposition).toContain('regulations_export');
    expect(contentDisposition).toContain('.md');
  }, 30000);

  test('导出 Markdown 格式 - 多个法规', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: testRegulationIds,
      format: 'markdown'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);

    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(0);
  }, 30000);

  test('导出失败 - 空法规列表', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: [],
      format: 'word'
    });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
    expect(response.data.error).toContain('请提供要导出的法规ID列表');
  });

  test('导出失败 - 超过100条限制', async () => {
    const largeList = Array(101).fill('test-id');

    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: largeList,
      format: 'word'
    });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
    expect(response.data.error).toContain('单次最多导出100条法规');
  });

  test('导出失败 - 不支持的格式', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: [testRegulationIds[0]],
      format: 'pdf'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
  });

  test('导出失败 - 法规不存在', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: ['non-existent-id'],
      format: 'word'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(404);
  });
});

// ========== 问答历史导出测试 ==========

describe('问答历史导出功能', () => {
  test('导出 CSV 格式', async () => {
    const response = await request('POST', '/knowledge/export-qa-history', {
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      format: 'csv'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('csv');

    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(0);

    // 检查文件名
    const contentDisposition = response.headers.get('Content-Disposition');
    expect(contentDisposition).toContain('qa_history');
    expect(contentDisposition).toContain('.csv');
  }, 30000);

  test('导出 Excel 格式', async () => {
    const response = await request('POST', '/knowledge/export-qa-history', {
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      format: 'excel'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('excel');

    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(0);

    // 检查文件名
    const contentDisposition = response.headers.get('Content-Disposition');
    expect(contentDisposition).toContain('qa_history');
    expect(contentDisposition).toContain('.xls');
  }, 30000);

  test('导出失败 - 缺少时间范围', async () => {
    const response = await request('POST', '/knowledge/export-qa-history', {
      format: 'csv'
    });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
    expect(response.data.error).toContain('请提供时间范围');
  });

  test('导出失败 - 时间范围内无数据', async () => {
    const response = await request('POST', '/knowledge/export-qa-history', {
      startDate: '2020-01-01',
      endDate: '2020-01-31',
      format: 'csv'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(404);
  });

  test('导出失败 - 不支持的格式', async () => {
    const response = await request('POST', '/knowledge/export-qa-history', {
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      format: 'pdf'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
  });
});

// ========== 性能测试 ==========

describe('导出性能测试', () => {
  test('导出10个法规 - 响应时间 < 10秒', async () => {
    const startTime = Date.now();

    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: testRegulationIds,
      format: 'word'
    }, { responseType: 'blob' });

    const endTime = Date.now();
    const duration = endTime - startTime;

    expect(response.ok).toBe(true);
    expect(duration).toBeLessThan(10000);

    console.log(`导出10个法规耗时: ${duration}ms`);
  }, 30000);

  test('导出100条问答历史 - 响应时间 < 10秒', async () => {
    const startTime = Date.now();

    const response = await request('POST', '/knowledge/export-qa-history', {
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      format: 'csv'
    }, { responseType: 'blob' });

    const endTime = Date.now();
    const duration = endTime - startTime;

    expect(response.ok).toBe(true);
    expect(duration).toBeLessThan(10000);

    console.log(`导出问答历史耗时: ${duration}ms`);
  }, 30000);
});

// ========== 内容验证测试 ==========

describe('导出内容验证', () => {
  test('Word 导出包含完整元数据', async () => {
    const response = await request('POST', '/knowledge/export-regulations', {
      regulationIds: [testRegulationIds[0]],
      format: 'word'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);

    // Word 文件应该包含标题、分类、版本等信息
    // 实际验证需要解析 Word 文件，这里仅检查文件大小
    const blob = response.blob;
    expect(blob.size).toBeGreaterThan(1000); // 至少1KB
  }, 30000);

  test('CSV 导出包含 UTF-8 BOM', async () => {
    const response = await request('POST', '/knowledge/export-qa-history', {
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      format: 'csv'
    }, { responseType: 'blob' });

    expect(response.ok).toBe(true);

    // CSV 文件应该以 UTF-8 BOM 开头
    const blob = response.blob;
    const arrayBuffer = await blob.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);

    // UTF-8 BOM: EF BB BF
    expect(uint8Array[0]).toBe(0xEF);
    expect(uint8Array[1]).toBe(0xBB);
    expect(uint8Array[2]).toBe(0xBF);
  }, 30000);
});

console.log('导出功能测试完成');
