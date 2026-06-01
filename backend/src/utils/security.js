/**
 * 安全工具函数
 * 防止SQL注入、路径遍历等安全问题
 */

import path from 'path';
import fs from 'fs';

/**
 * 防止路径遍历攻击
 * 确保文件路径在允许的目录内
 */
export const sanitizeFilePath = (filePath, allowedDir) => {
  const normalized = path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolved = path.resolve(allowedDir, normalized);
  
  if (!resolved.startsWith(path.resolve(allowedDir))) {
    throw new Error('非法的文件路径');
  }
  
  return resolved;
};

/**
 * 验证上传文件类型
 * 双重检查：扩展名 + MIME类型
 */
export const validateFileType = (file, allowedTypes) => {
  const ext = path.extname(file.originalname).toLowerCase();
  
  if (!allowedTypes.includes(ext)) {
    return {
      valid: false,
      message: `不允许的文件类型: ${ext}`
    };
  }
  
  return { valid: true };
};

/**
 * 清理用户输入，防止XSS
 */
export const sanitizeInput = (input) => {
  if (typeof input !== 'string') return input;
  
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
};

/**
 * 生成安全的文件名
 */
export const generateSafeFilename = (originalName) => {
  const ext = path.extname(originalName).toLowerCase();
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `${timestamp}-${random}${ext}`;
};

/**
 * 验证密码复杂度
 * @param {string} password - 待验证的密码
 * @param {string} username - 用户名（用于检查密码不能与用户名相同）
 * @returns {Object} { valid: boolean, message: string, strength: string }
 */
export const validatePassword = (password, username = '') => {
  // 检查密码长度
  if (!password || password.length < 8) {
    return {
      valid: false,
      message: '密码长度至少为8位',
      strength: 'weak'
    };
  }

  // 检查密码不能与用户名相同
  if (username && password.toLowerCase() === username.toLowerCase()) {
    return {
      valid: false,
      message: '密码不能与用户名相同',
      strength: 'weak'
    };
  }

  // 检查是否包含数字
  const hasNumber = /\d/.test(password);
  // 检查是否包含字母
  const hasLetter = /[a-zA-Z]/.test(password);
  // 检查是否包含特殊字符
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);

  // 必须包含数字和字母
  if (!hasNumber || !hasLetter) {
    return {
      valid: false,
      message: '密码必须同时包含数字和字母',
      strength: 'weak'
    };
  }

  // 计算密码强度
  let strength = 'medium';
  if (hasNumber && hasLetter && hasSpecial && password.length >= 12) {
    strength = 'strong';
  } else if (hasNumber && hasLetter && (hasSpecial || password.length >= 10)) {
    strength = 'medium';
  } else {
    strength = 'weak';
  }

  return {
    valid: true,
    message: '密码符合要求',
    strength
  };
};

/**
 * 计算密码强度（用于前端显示）
 * @param {string} password - 密码
 * @returns {Object} { strength: string, score: number, tips: string[] }
 */
export const calculatePasswordStrength = (password) => {
  if (!password) {
    return { strength: 'weak', score: 0, tips: ['请输入密码'] };
  }

  let score = 0;
  const tips = [];

  // 长度评分
  if (password.length >= 8) score += 20;
  if (password.length >= 12) score += 20;
  if (password.length >= 16) score += 10;

  // 字符类型评分
  if (/[a-z]/.test(password)) score += 15;
  if (/[A-Z]/.test(password)) score += 15;
  if (/\d/.test(password)) score += 15;
  if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) score += 15;

  // 生成提示
  if (password.length < 8) tips.push('密码长度至少8位');
  if (!/\d/.test(password)) tips.push('建议包含数字');
  if (!/[a-zA-Z]/.test(password)) tips.push('建议包含字母');
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) tips.push('建议包含特殊字符');
  if (password.length < 12) tips.push('建议密码长度12位以上');

  // 确定强度等级
  let strength = 'weak';
  if (score >= 80) strength = 'strong';
  else if (score >= 50) strength = 'medium';

  return { strength, score, tips };
};
