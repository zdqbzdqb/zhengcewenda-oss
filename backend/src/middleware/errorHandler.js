/**
 * 统一错误处理中间件
 */

export const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export const handleRouteError = (res, error, context = '') => {
  console.error(`[Route Error]${context ? ' - ' + context : ''}`, error.message);
  if (error.stack) {
    console.error(error.stack);
  }
  
  const statusCode = error.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    error: statusCode === 500 ? '服务器内部错误' : error.message
  });
};

export const validateParams = (params, requiredFields) => {
  const missing = requiredFields.filter(field => !params[field]);
  if (missing.length > 0) {
    throw new Error(`缺少必需参数: ${missing.join(', ')}`);
  }
};
