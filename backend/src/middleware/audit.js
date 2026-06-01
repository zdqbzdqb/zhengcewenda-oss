import { getPool } from '../models/mysqlModel.js';

// 审计操作类型常量
export const AUDIT_ACTIONS = {
  LOGIN: 'login',
  LOGOUT: 'logout',
  IMPORT: 'import',
  DELETE: 'delete',
  UPDATE_SETTINGS: 'update_settings',
  REFRESH_INDEX: 'refresh_index',
  CREATE_USER: 'create_user',
  UPDATE_USER: 'update_user',
  DELETE_USER: 'delete_user'
};

// 敏感字段列表（不应记录在审计日志中）
const SENSITIVE_FIELDS = ['password', 'token', 'secret', 'apiKey', 'api_key'];
let auditTableReady = false;

async function ensureAuditTable(pool) {
  if (auditTableReady) return;

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INT PRIMARY KEY AUTO_INCREMENT,
      user_id VARCHAR(64) NULL,
      username VARCHAR(100) NULL,
      action VARCHAR(50) NOT NULL,
      target_type VARCHAR(50) NULL,
      target_id VARCHAR(100) NULL,
      details JSON NULL,
      ip_address VARCHAR(45) NULL,
      user_agent TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_user (user_id),
      INDEX idx_action (action),
      INDEX idx_created (created_at),
      INDEX idx_target (target_type, target_id),
      INDEX idx_username (username)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  auditTableReady = true;
}

// 过滤敏感信息
function sanitizeData(data) {
  if (!data || typeof data !== 'object') return data;

  const sanitized = Array.isArray(data) ? [...data] : { ...data };

  for (const key in sanitized) {
    if (SENSITIVE_FIELDS.some(field => key.toLowerCase().includes(field.toLowerCase()))) {
      sanitized[key] = '***REDACTED***';
    } else if (typeof sanitized[key] === 'object' && sanitized[key] !== null) {
      sanitized[key] = sanitizeData(sanitized[key]);
    }
  }

  return sanitized;
}

// 获取真实IP地址（考虑代理情况）
function getRealIpAddress(req) {
  // 检查常见的代理头
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    // x-forwarded-for 可能包含多个IP，取第一个
    return forwardedFor.split(',')[0].trim();
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    return realIp;
  }

  // 回退到连接的远程地址
  return req.ip || req.connection?.remoteAddress || req.socket?.remoteAddress || 'unknown';
}

/**
 * 记录审计日志
 * @param {Object} data - 审计日志数据
 * @param {number} data.userId - 用户ID
 * @param {string} data.username - 用户名
 * @param {string} data.action - 操作类型
 * @param {string} data.targetType - 目标类型
 * @param {number} data.targetId - 目标ID
 * @param {Object} data.details - 操作详情
 * @param {string} data.ipAddress - IP地址
 * @param {string} data.userAgent - 用户代理
 */
export async function logAudit(data) {
  try {
    const pool = await getPool();
    await ensureAuditTable(pool);

    // 过滤敏感信息
    const sanitizedDetails = sanitizeData(data.details || {});

    await pool.execute(
      `INSERT INTO audit_logs
       (user_id, username, action, target_type, target_id, details, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.userId || null,
        data.username || null,
        data.action,
        data.targetType || null,
        data.targetId || null,
        JSON.stringify(sanitizedDetails),
        data.ipAddress || null,
        data.userAgent || null
      ]
    );

    console.log(`[Audit] 记录操作: ${data.action} by ${data.username || 'anonymous'}`);
  } catch (error) {
    // 审计日志记录失败不应影响主流程，只记录错误
    console.error('[Audit] 日志记录失败:', error.message);
  }
}

/**
 * 审计中间件
 * 用于自动记录路由操作的审计日志
 * @param {string} action - 操作类型
 * @param {string} targetType - 目标类型（可选）
 * @returns {Function} Express中间件函数
 */
export function auditMiddleware(action, targetType = null) {
  return async (req, res, next) => {
    // 保存原始的 res.json 方法
    const originalJson = res.json.bind(res);

    // 重写 res.json 方法以在响应后记录审计日志
    res.json = function(data) {
      // 只在成功响应时记录审计日志（状态码 < 400 且 success !== false）
      if (data.success !== false && res.statusCode < 400) {
        // 异步记录审计日志，不阻塞响应
        setImmediate(() => {
          logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            action,
            targetType,
            targetId: req.params.id || data.id || data.data?.id || null,
            details: {
              method: req.method,
              path: req.path,
              body: sanitizeData(req.body),
              query: req.query,
              params: req.params
            },
            ipAddress: getRealIpAddress(req),
            userAgent: req.get('user-agent')
          });
        });
      }

      // 调用原始的 json 方法
      return originalJson(data);
    };

    next();
  };
}

/**
 * 手动记录审计日志（用于特殊场景）
 * @param {Object} req - Express请求对象
 * @param {string} action - 操作类型
 * @param {string} targetType - 目标类型
 * @param {number} targetId - 目标ID
 * @param {Object} additionalDetails - 额外的详情信息
 */
export async function manualAudit(req, action, targetType = null, targetId = null, additionalDetails = {}) {
  await logAudit({
    userId: req.user?.id,
    username: req.user?.username,
    action,
    targetType,
    targetId,
    details: {
      method: req.method,
      path: req.path,
      ...sanitizeData(additionalDetails)
    },
    ipAddress: getRealIpAddress(req),
    userAgent: req.get('user-agent')
  });
}
