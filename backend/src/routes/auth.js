/**
 * 用户认证路由
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getPool } from '../models/mysqlModel.js';
import { authenticateToken } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { auditMiddleware, AUDIT_ACTIONS } from '../middleware/audit.js';
import { validatePassword } from '../utils/security.js';

const router = Router();

router.post('/login', auditMiddleware(AUDIT_ACTIONS.LOGIN), asyncHandler(async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ success: false, error: '用户名和密码不能为空' });
  }

  const pool = await getPool();
  const [users] = await pool.execute('SELECT * FROM users WHERE username = ?', [username]);

  if (users.length === 0) {
    return res.status(401).json({ success: false, error: '用户名或密码错误' });
  }

  const user = users[0];
  const validPassword = await bcrypt.compare(password, user.password_hash);

  if (!validPassword) {
    return res.status(401).json({ success: false, error: '用户名或密码错误' });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error('JWT_SECRET 未配置');
    return res.status(500).json({ success: false, error: '服务器配置错误' });
  }

  const token = jwt.sign(
    { userId: user.id, role: user.role },
    secret,
    { expiresIn: '7d' }
  );

  res.json({
    success: true,
    data: {
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role
      },
      requirePasswordChange: user.force_password_change || false
    }
  });
}));

router.get('/me', authenticateToken, asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: req.user
  });
}));

// 登出接口（可选，用于记录登出审计日志）
router.post('/logout', authenticateToken, auditMiddleware(AUDIT_ACTIONS.LOGOUT), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    message: '登出成功'
  });
}));

// 修改密码接口（需要旧密码验证）
router.post('/change-password', authenticateToken, auditMiddleware(AUDIT_ACTIONS.SETTINGS_UPDATE), asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const userId = req.user.userId;

  if (!oldPassword || !newPassword) {
    return res.status(400).json({ success: false, error: '旧密码和新密码不能为空' });
  }

  const pool = await getPool();
  const [users] = await pool.execute('SELECT * FROM users WHERE id = ?', [userId]);

  if (users.length === 0) {
    return res.status(404).json({ success: false, error: '用户不存在' });
  }

  const user = users[0];

  // 验证旧密码
  const validOldPassword = await bcrypt.compare(oldPassword, user.password_hash);
  if (!validOldPassword) {
    return res.status(401).json({ success: false, error: '旧密码错误' });
  }

  // 验证新密码复杂度
  const validation = validatePassword(newPassword, user.username);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.message });
  }

  // 检查新密码不能与旧密码相同
  const sameAsOld = await bcrypt.compare(newPassword, user.password_hash);
  if (sameAsOld) {
    return res.status(400).json({ success: false, error: '新密码不能与旧密码相同' });
  }

  // 加密新密码
  const newPasswordHash = await bcrypt.hash(newPassword, 10);

  // 更新密码
  await pool.execute(
    'UPDATE users SET password_hash = ?, password_changed_at = NOW(), force_password_change = FALSE WHERE id = ?',
    [newPasswordHash, userId]
  );

  res.json({
    success: true,
    message: '密码修改成功'
  });
}));

// 重置密码接口（仅管理员可用，不需要旧密码）
router.post('/reset-password', authenticateToken, auditMiddleware(AUDIT_ACTIONS.SETTINGS_UPDATE), asyncHandler(async (req, res) => {
  const { targetUserId, newPassword, forceChange } = req.body;
  const currentUserId = req.user.userId;
  const currentUserRole = req.user.role;

  // 只有管理员可以重置其他用户密码
  if (currentUserRole !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足，只有管理员可以重置密码' });
  }

  if (!targetUserId || !newPassword) {
    return res.status(400).json({ success: false, error: '目标用户ID和新密码不能为空' });
  }

  const pool = await getPool();
  const [users] = await pool.execute('SELECT * FROM users WHERE id = ?', [targetUserId]);

  if (users.length === 0) {
    return res.status(404).json({ success: false, error: '目标用户不存在' });
  }

  const targetUser = users[0];

  // 验证新密码复杂度
  const validation = validatePassword(newPassword, targetUser.username);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.message });
  }

  // 加密新密码
  const newPasswordHash = await bcrypt.hash(newPassword, 10);

  // 更新密码，可选择是否强制用户下次登录修改密码
  await pool.execute(
    'UPDATE users SET password_hash = ?, password_changed_at = NOW(), force_password_change = ? WHERE id = ?',
    [newPasswordHash, forceChange === true, targetUserId]
  );

  res.json({
    success: true,
    message: '密码重置成功'
  });
}));

export default router;
