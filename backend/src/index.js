import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

import processRoutes from './routes/processes.js';
import qaRoutes from './routes/qa.js';
import documentRoutes from './routes/documents.js';
import adminRoutes from './routes/admin.js';
import knowledgeRoutes from './routes/knowledge.js';
import procurementRoutes from './routes/procurement.js';
import incrementalRoutes from './routes/incremental.js';
import settingsRoutes from './routes/settings.js';
import priorityRoutes from './routes/priority.js';
import importRoutes from './routes/import.js';
import compilationRoutes from './routes/compilations.js';
import authRoutes from './routes/auth.js';
import regulationLevelsRoutes from './routes/regulationLevels.js';

import { testConnection } from './models/mysqlModel.js';
import { performHealthCheck } from './utils/healthCheck.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 测试数据库连接
testConnection().then(connected => {
  if (!connected) {
    console.error('⚠️  Database connection failed, server may not work properly');
  }
});

const app = express();
const PORT = process.env.PORT || 3001;

// Security Middleware
const corsOptions = {
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// Static files for uploads (restrict access)
app.use('/uploads', (req, res, next) => {
  const ext = path.extname(req.url).toLowerCase();
  const allowedExts = ['.jpg', '.jpeg', '.png', '.gif', '.pdf', '.doc', '.docx', '.xls', '.xlsx'];
  if (ext && !allowedExts.includes(ext)) {
    return res.status(403).json({ error: '不支持的文件类型' });
  }
  next();
}, express.static(path.join(__dirname, '../uploads')));

// Serve frontend static files (production/offline mode)
const frontendDist = path.join(__dirname, '../../frontend/dist');
app.use(express.static(frontendDist));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/processes', processRoutes);
app.use('/api/qa', qaRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/procurement', procurementRoutes);
app.use('/api/incremental', incrementalRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/priority', priorityRoutes);
app.use('/api/import', importRoutes);
app.use('/api/compilations', compilationRoutes);
app.use('/api/regulation-levels', regulationLevelsRoutes);

// Health check endpoints (no authentication required)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    message: '服务运行中'
  });
});

// Full health check with all components
app.get('/api/health/full', async (req, res) => {
  try {
    const healthStatus = await performHealthCheck();

    // 根据状态设置 HTTP 状态码
    const statusCode = healthStatus.status === 'unhealthy' ? 503 : 200;

    res.status(statusCode).json(healthStatus);
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: '健康检查失败',
      error: error.message
    });
  }
});

// SPA fallback — 所有非 API 路径返回 index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendDist, 'index.html'));
});

// Error handling (don't leak sensitive info in production)
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  if (process.env.NODE_ENV !== 'production') {
    console.error(err.stack);
  }
  
  const isDev = process.env.NODE_ENV !== 'production';
  const statusCode = err.statusCode || err.status || 500;
  
  res.status(statusCode).json({ 
    error: statusCode === 500 ? '服务器内部错误' : (err.message || '请求处理失败'),
    ...(isDev && { stack: err.stack, detail: err.message })
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Policy Guide Server running on http://localhost:${PORT}`);
  console.log(`📁 Upload directory: ${path.join(__dirname, '../uploads')}`);
});

export default app;
