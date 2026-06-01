/**
 * JWT认证中间件
 * 保护需要管理员权限的路由
 */
import jwt from 'jsonwebtoken';
import { getPool } from '../models/mysqlModel.js';

export const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, error: '未提供认证令牌' });
  }

  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      console.error('JWT_SECRET 未配置');
      return res.status(500).json({ success: false, error: '服务器配置错误' });
    }
    const decoded = jwt.verify(token, secret);
    const pool = await getPool();
    const [users] = await pool.execute('SELECT id, username, role, created_at FROM users WHERE id = ?', [decoded.userId]);

    if (users.length === 0) {
      return res.status(401).json({ success: false, error: '用户不存在' });
    }

    req.user = users[0];
    next();
  } catch (error) {
    return res.status(403).json({ success: false, error: '无效的认证令牌' });
  }
};

export const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '需要管理员权限' });
  }
  next();
};
