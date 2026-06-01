import express from 'express';
import fs from 'fs';
import { auditMiddleware, AUDIT_ACTIONS } from '../middleware/audit.js';

const router = express.Router();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const ENV_PATH = './.env';
const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5:32b';
const DEFAULT_INTERNAL_MODEL = 'deepseek-r1:latest';
const DEFAULT_EMBED_MODEL = 'nomic-embed-text:latest';
const DEFAULT_INTERNAL_API_TYPE = 'ollama-compatible';

function readEnvContent() {
  return fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf-8') : '';
}

function writeEnvUpdates(updates) {
  let envContent = readEnvContent();

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined || value === null) continue;
    const regex = new RegExp(`^${key}=.*$`, 'm');
    if (regex.test(envContent)) {
      envContent = envContent.replace(regex, `${key}=${value}`);
    } else {
      envContent += `\n${key}=${value}`;
    }
  }

  fs.writeFileSync(ENV_PATH, envContent);
}

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function openAIChatEndpoint(baseUrl) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  if (normalized.endsWith('/chat/completions')) return normalized;
  return `${normalized}/chat/completions`;
}

function apiHeaders(apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

router.post('/check-password', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    res.json({ success: true, message: 'verified' });
  } else {
    res.json({ success: false, error: 'invalid password' });
  }
});

router.get('/llm', (req, res) => {
  const provider = process.env.LLM_PROVIDER || 'ollama';
  const internalApiUrl = process.env.LLM_INTERNAL_API_URL || '';
  const internalChatModel = process.env.LLM_INTERNAL_CHAT_MODEL || '';
  const internalEmbedModel = process.env.LLM_INTERNAL_EMBED_MODEL || '';

  res.json({
    success: true,
    data: {
      enabled: process.env.LLM_ENABLED === 'true',
      provider,
      apiUrl: process.env.LLM_API_URL || (provider === 'internal' ? internalApiUrl : DEFAULT_OLLAMA_URL),
      model: process.env.LLM_MODEL || (provider === 'internal' ? (internalChatModel || DEFAULT_INTERNAL_MODEL) : DEFAULT_OLLAMA_MODEL),
      embedModel: process.env.LLM_EMBED_MODEL || (provider === 'internal' ? internalEmbedModel : DEFAULT_EMBED_MODEL),
      temperature: parseFloat(process.env.LLM_TEMPERATURE) || 0.7,
      maxTokens: parseInt(process.env.LLM_MAX_TOKENS) || 2000,
      internalApiUrl,
      internalChatModel,
      internalEmbedModel,
      internalApiType: process.env.LLM_INTERNAL_API_TYPE || DEFAULT_INTERNAL_API_TYPE,
      internalMaxConcurrency: parseInt(process.env.LLM_INTERNAL_MAX_CONCURRENCY) || 8,
      apiKeyConfigured: Boolean(process.env.LLM_INTERNAL_API_KEY),
      apiKey: ''
    }
  });
});

router.post('/llm', auditMiddleware(AUDIT_ACTIONS.UPDATE_SETTINGS, 'llm_config'), (req, res) => {
  try {
    const {
      enabled,
      provider,
      apiUrl,
      model,
      embedModel,
      temperature,
      maxTokens,
      internalApiUrl,
      internalChatModel,
      internalEmbedModel,
      internalApiType,
      internalMaxConcurrency,
      apiKey
    } = req.body;

    const normalizedProvider = provider || 'ollama';
    const effectiveApiUrl = normalizedProvider === 'internal'
      ? (internalApiUrl || apiUrl || '')
      : (apiUrl || DEFAULT_OLLAMA_URL);
    const effectiveModel = normalizedProvider === 'internal'
      ? (internalChatModel || model || DEFAULT_INTERNAL_MODEL)
      : (model || DEFAULT_OLLAMA_MODEL);
    const effectiveEmbedModel = normalizedProvider === 'internal'
      ? (internalEmbedModel || embedModel || DEFAULT_EMBED_MODEL)
      : (embedModel || DEFAULT_EMBED_MODEL);
    const maxConcurrency = internalMaxConcurrency?.toString() || '8';

    process.env.LLM_ENABLED = enabled ? 'true' : 'false';
    process.env.LLM_PROVIDER = normalizedProvider;
    process.env.LLM_API_URL = effectiveApiUrl;
    process.env.LLM_MODEL = effectiveModel;
    process.env.LLM_EMBED_MODEL = effectiveEmbedModel;
    process.env.LLM_TEMPERATURE = temperature?.toString() || '0.7';
    process.env.LLM_MAX_TOKENS = maxTokens?.toString() || '2000';

    if (normalizedProvider === 'internal') {
      process.env.LLM_INTERNAL_API_URL = effectiveApiUrl;
      process.env.LLM_INTERNAL_CHAT_MODEL = effectiveModel;
      process.env.LLM_INTERNAL_EMBED_MODEL = effectiveEmbedModel;
      process.env.LLM_INTERNAL_API_TYPE = internalApiType || DEFAULT_INTERNAL_API_TYPE;
      process.env.LLM_INTERNAL_MAX_CONCURRENCY = maxConcurrency;
      if (apiKey && String(apiKey).trim()) {
        process.env.LLM_INTERNAL_API_KEY = String(apiKey).trim();
      }
    }

    const updates = {
      LLM_ENABLED: enabled ? 'true' : 'false',
      LLM_PROVIDER: normalizedProvider,
      LLM_API_URL: effectiveApiUrl,
      LLM_MODEL: effectiveModel,
      LLM_EMBED_MODEL: effectiveEmbedModel,
      LLM_TEMPERATURE: temperature?.toString() || '0.7',
      LLM_MAX_TOKENS: maxTokens?.toString() || '2000'
    };

    if (normalizedProvider === 'internal') {
      Object.assign(updates, {
        LLM_INTERNAL_API_URL: effectiveApiUrl,
        LLM_INTERNAL_CHAT_MODEL: effectiveModel,
        LLM_INTERNAL_EMBED_MODEL: effectiveEmbedModel,
        LLM_INTERNAL_API_TYPE: internalApiType || DEFAULT_INTERNAL_API_TYPE,
        LLM_INTERNAL_MAX_CONCURRENCY: maxConcurrency
      });

      if (apiKey && String(apiKey).trim()) {
        updates.LLM_INTERNAL_API_KEY = String(apiKey).trim();
      }
    }

    writeEnvUpdates(updates);
    res.json({ success: true, message: 'settings saved' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/ollama/models', async (req, res) => {
  try {
    const apiUrl = req.query.url || process.env.LLM_API_URL || DEFAULT_OLLAMA_URL;

    const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/tags`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status}`);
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
      message: 'cannot connect to Ollama service'
    });
  }
});

router.post('/ollama/test', async (req, res) => {
  try {
    const { apiUrl } = req.body;

    const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/tags`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) {
      throw new Error(`connection failed: ${response.status}`);
    }

    const data = await response.json();

    res.json({
      success: true,
      message: 'connection ok',
      models: data.models?.length || 0
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
      message: error.message
    });
  }
});

router.post('/internal/test', async (req, res) => {
  try {
    const {
      apiUrl,
      internalApiUrl,
      model,
      internalChatModel,
      internalApiType,
      apiKey
    } = req.body;
    const baseUrl = internalApiUrl || apiUrl || process.env.LLM_INTERNAL_API_URL || process.env.LLM_API_URL;
    const chatModel = internalChatModel || model || process.env.LLM_INTERNAL_CHAT_MODEL || process.env.LLM_MODEL;
    const token = apiKey || process.env.LLM_INTERNAL_API_KEY;
    const apiType = internalApiType || process.env.LLM_INTERNAL_API_TYPE || DEFAULT_INTERNAL_API_TYPE;

    if (!baseUrl) throw new Error('internal API URL is required');
    if (!chatModel) throw new Error('chat model is required');

    const response = apiType === 'openai-compatible'
      ? await fetch(openAIChatEndpoint(baseUrl), {
          method: 'POST',
          headers: apiHeaders(token),
          body: JSON.stringify({
            model: chatModel,
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 8,
            temperature: 0,
            stream: false
          }),
          signal: AbortSignal.timeout(10000)
        })
      : await fetch(`${normalizeBaseUrl(baseUrl)}/api/chat`, {
          method: 'POST',
          headers: apiHeaders(token),
          body: JSON.stringify({
            model: chatModel,
            messages: [{ role: 'user', content: 'ping' }],
            options: {
              temperature: 0,
              num_predict: 8
            },
            stream: false
          }),
          signal: AbortSignal.timeout(10000)
        });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`connection failed: ${response.status} ${body.substring(0, 120)}`);
    }

    res.json({ success: true, message: `internal API connection ok (${apiType})` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message, message: error.message });
  }
});

export default router;
