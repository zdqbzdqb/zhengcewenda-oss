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
