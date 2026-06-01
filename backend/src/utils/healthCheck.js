/**
 * 系统健康检查工具模块
 *
 * 提供全面的系统组件健康检查功能：
 * - MySQL 数据库连接
 * - Ollama LLM 服务
 * - BM25 索引状态
 * - 磁盘空间（uploads 目录）
 */

import mysql from 'mysql2/promise';
import axios from 'axios';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 检查 MySQL 数据库连接
 * @returns {Promise<Object>} 数据库健康状态
 */
export async function checkDatabase() {
  try {
    const connection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'policy_guide'
    });

    const startTime = Date.now();
    await connection.ping();
    const latency = Date.now() - startTime;

    await connection.end();

    return {
      status: 'ok',
      latency: latency,
      message: '数据库连接正常'
    };
  } catch (error) {
    return {
      status: 'error',
      message: '数据库连接失败',
      error: error.message
    };
  }
}

/**
 * 检查 Ollama 服务
 * @returns {Promise<Object>} Ollama 服务健康状态
 */
export async function checkOllama() {
  try {
    const ollamaUrl = process.env.LLM_API_URL || 'http://localhost:11434';
    const startTime = Date.now();

    const response = await axios.get(`${ollamaUrl}/api/tags`, {
      timeout: 5000
    });

    const latency = Date.now() - startTime;
    const models = response.data.models || [];
    const targetModel = process.env.LLM_MODEL || 'qwen3.6:27b';
    const modelExists = models.some(m => m.name === targetModel);

    return {
      status: modelExists ? 'ok' : 'warning',
      latency: latency,
      model: targetModel,
      modelExists: modelExists,
      availableModels: models.map(m => m.name),
      message: modelExists ? 'Ollama服务正常' : `模型 ${targetModel} 未找到`
    };
  } catch (error) {
    return {
      status: 'error',
      message: 'Ollama服务不可用',
      error: error.message
    };
  }
}

/**
 * 检查 BM25 索引状态
 * @returns {Promise<Object>} BM25 索引健康状态
 */
export async function checkBM25Index() {
  try {
    // 动态导入以避免循环依赖
    const { getBM25IndexStatus } = await import('../services/lawQAAgent.js');
    const indexStatus = getBM25IndexStatus();

    return {
      status: indexStatus.isReady ? 'ok' : 'warning',
      documentCount: indexStatus.documentCount,
      lastRefreshTime: indexStatus.lastRefreshTime,
      indexSizeBytes: indexStatus.indexSizeBytes,
      message: indexStatus.isReady ? 'BM25索引正常' : 'BM25索引未初始化'
    };
  } catch (error) {
    return {
      status: 'error',
      message: 'BM25索引检查失败',
      error: error.message
    };
  }
}

/**
 * 检查磁盘空间（uploads 目录）
 * @returns {Promise<Object>} 磁盘空间健康状态
 */
export async function checkDiskSpace() {
  try {
    const uploadsDir = path.join(__dirname, '../../uploads');

    // 检查目录是否存在
    try {
      await fs.access(uploadsDir);
    } catch {
      return {
        status: 'warning',
        message: 'uploads目录不存在',
        path: uploadsDir
      };
    }

    // 计算目录大小
    let totalSize = 0;
    let fileCount = 0;

    async function calculateDirSize(dirPath) {
      try {
        const entries = await fs.readdir(dirPath, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = path.join(dirPath, entry.name);

          if (entry.isDirectory()) {
            await calculateDirSize(fullPath);
          } else if (entry.isFile()) {
            try {
              const stats = await fs.stat(fullPath);
              totalSize += stats.size;
              fileCount++;
            } catch (error) {
              // 忽略单个文件错误
            }
          }
        }
      } catch (error) {
        // 忽略目录读取错误
      }
    }

    await calculateDirSize(uploadsDir);

    const totalSizeMB = (totalSize / 1024 / 1024).toFixed(2);
    const warningThreshold = 1000; // 1GB

    return {
      status: totalSizeMB < warningThreshold ? 'ok' : 'warning',
      usedSpaceMB: parseFloat(totalSizeMB),
      fileCount: fileCount,
      path: uploadsDir,
      message: totalSizeMB < warningThreshold ? '磁盘空间充足' : '磁盘空间不足'
    };
  } catch (error) {
    return {
      status: 'error',
      message: '磁盘空间检查失败',
      error: error.message
    };
  }
}

/**
 * 执行综合健康检查
 * @returns {Promise<Object>} 完整的系统健康状态
 */
export async function performHealthCheck() {
  const checks = await Promise.all([
    checkDatabase(),
    checkOllama(),
    checkBM25Index(),
    checkDiskSpace()
  ]);

  const [database, ollama, bm25Index, diskSpace] = checks;

  // 判断整体状态
  const hasError = checks.some(c => c.status === 'error');
  const hasWarning = checks.some(c => c.status === 'warning');

  let overallStatus = 'healthy';
  if (hasError) {
    overallStatus = 'unhealthy';
  } else if (hasWarning) {
    overallStatus = 'degraded';
  }

  return {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    checks: {
      database,
      ollama,
      bm25Index,
      diskSpace
    }
  };
}
