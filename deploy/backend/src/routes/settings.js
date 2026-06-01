import express from 'express';
import fs from 'fs';
import { ragService } from '../services/ragService.js';

const router = express.Router();

// 管理员密码验证
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

router.post('/check-password', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    res.json({ success: true, message: '验证成功' });
  } else {
    res.json({ success: false, error: '密码错误' });
  }
});



// 获取LLM设置
router.get('/llm', (req, res) => {
  const settings = {
    enabled: process.env.LLM_ENABLED === 'true',
    provider: process.env.LLM_PROVIDER || 'ollama',
    apiUrl: process.env.LLM_API_URL || 'http://localhost:11434',
    model: process.env.LLM_MODEL || 'qwen2.5:32b',
    embedModel: process.env.LLM_EMBED_MODEL || 'nomic-embed-text:latest',
    temperature: parseFloat(process.env.LLM_TEMPERATURE) || 0.7,
    maxTokens: parseInt(process.env.LLM_MAX_TOKENS) || 2000
  };
  res.json({ success: true, data: settings });
});

// 保存LLM设置
router.post('/llm', (req, res) => {
  try {
    const { enabled, provider, apiUrl, model, embedModel, temperature, maxTokens } = req.body;
    
    process.env.LLM_ENABLED = enabled ? 'true' : 'false';
    process.env.LLM_PROVIDER = provider || 'ollama';
    process.env.LLM_API_URL = apiUrl || 'http://localhost:11434';
    process.env.LLM_MODEL = model || 'qwen2.5:32b';
    process.env.LLM_EMBED_MODEL = embedModel || 'nomic-embed-text:latest';
    process.env.LLM_TEMPERATURE = temperature?.toString() || '0.7';
    process.env.LLM_MAX_TOKENS = maxTokens?.toString() || '2000';
    
    const envPath = './.env';
    let envContent = '';
    
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf-8');
    }
    
    const updates = {
      'LLM_ENABLED': enabled ? 'true' : 'false',
      'LLM_PROVIDER': provider || 'ollama',
      'LLM_API_URL': apiUrl || 'http://localhost:11434',
      'LLM_MODEL': model || 'qwen2.5:32b',
      'LLM_EMBED_MODEL': embedModel || 'nomic-embed-text:latest',
      'LLM_TEMPERATURE': temperature?.toString() || '0.7',
      'LLM_MAX_TOKENS': maxTokens?.toString() || '2000'
    };
    
    for (const [key, value] of Object.entries(updates)) {
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(envContent)) {
        envContent = envContent.replace(regex, `${key}=${value}`);
      } else {
        envContent += `\n${key}=${value}`;
      }
    }
    
    fs.writeFileSync(envPath, envContent);
    res.json({ success: true, message: '设置已保存' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取本地Ollama可用模型列表
router.get('/ollama/models', async (req, res) => {
  try {
    const apiUrl = req.query.url || process.env.LLM_API_URL || 'http://localhost:11434';
    
    const response = await fetch(`${apiUrl}/api/tags`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    
    if (!response.ok) {
      throw new Error(`Ollama API 返回错误: ${response.status}`);
    }
    
    const data = await response.json();
    const models = data.models || [];
    
    res.json({ 
      success: true, 
      data: models.map(m => ({
        name: m.name,
        size: m.size,
        modified: m.modified_at
      }))
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message,
      message: '无法连接到Ollama服务，请检查地址是否正确'
    });
  }
});

// 测试Ollama连接
router.post('/ollama/test', async (req, res) => {
  try {
    const { apiUrl } = req.body;
    
    const response = await fetch(`${apiUrl}/api/tags`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    
    if (!response.ok) {
      throw new Error(`连接失败: ${response.status}`);
    }
    
    const data = await response.json();
    
    res.json({ 
      success: true, 
      message: '连接成功',
      models: data.models?.length || 0
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

export default router;
