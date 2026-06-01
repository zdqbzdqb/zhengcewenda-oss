import { Router } from 'express';
import ragService from '../services/ragService.js';

const router = Router();

// 初始化 RAG 服务
router.post('/init', async (req, res) => {
  try {
    await ragService.init();
    res.json({ success: true, message: 'RAG 服务已初始化' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 语义搜索
router.get('/search', async (req, res) => {
  try {
    const { q, category, nResults } = req.query;
    if (!q) {
      return res.status(400).json({ success: false, error: '缺少查询参数 q' });
    }
    
    const results = await ragService.semanticSearch(q, {
      category,
      nResults: parseInt(nResults) || 5
    });
    
    res.json({ success: true, data: results });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 智能问答
router.post('/ask', async (req, res) => {
  try {
    const { question, context } = req.body;
    
    if (!question) {
      return res.status(400).json({ success: false, error: '缺少问题' });
    }
    
    const result = await ragService.questionAnswer(question, context || {});
    
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
