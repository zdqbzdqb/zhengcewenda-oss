import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const DEFAULT_TIMEOUT_MS = 30000;
const unavailableCommands = new Set();

function normalizeText(text = '') {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function collectStructuredText(value, output = []) {
  if (value === null || value === undefined) return output;

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const text = normalizeText(value);
    if (text) output.push(text);
    return output;
  }

  if (Array.isArray(value)) {
    for (const item of value) collectStructuredText(item, output);
    return output;
  }

  if (typeof value !== 'object') return output;

  const directFields = ['text', 'content', 'value', 'title', 'summary'];
  for (const field of directFields) {
    if (typeof value[field] === 'string') {
      const text = normalizeText(value[field]);
      if (text) output.push(text);
    }
  }

  if (value.attributes && typeof value.attributes === 'object') {
    const attributes = value.attributes;
    for (const field of directFields) {
      if (typeof attributes[field] === 'string') {
        const text = normalizeText(attributes[field]);
        if (text) output.push(text);
      }
    }
  }

  for (const [key, child] of Object.entries(value)) {
    if (directFields.includes(key) || key === 'attributes' || key === 'path' || key === 'tag') continue;
    collectStructuredText(child, output);
  }

  return output;
}

function normalizeStructuredOutput(rawOutput = '') {
  const raw = normalizeText(rawOutput);
  if (!raw) return '';

  try {
    const parsed = JSON.parse(raw);
    const texts = collectStructuredText(parsed);
    return [...new Set(texts)].join('\n').trim();
  } catch (_) {
    return raw;
  }
}

async function defaultRunOfficeCli(command, args, options = {}) {
  const env = {
    ...process.env,
    OFFICECLI_SKIP_UPDATE: process.env.OFFICECLI_SKIP_UPDATE || '1'
  };
  const result = await execFileAsync(command, args, {
    timeout: options.timeoutMs || DEFAULT_TIMEOUT_MS,
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024,
    env
  });
  return result.stdout || '';
}

export async function extractDocxWithOfficeCli(filePath, options = {}) {
  if (process.env.ENABLE_OFFICECLI_DOCX === 'false') return '';

  const command = options.command || process.env.OFFICECLI_PATH || 'officecli';
  if (!options.runOfficeCli && unavailableCommands.has(command)) return '';

  const runOfficeCli = options.runOfficeCli || defaultRunOfficeCli;
  const attempts = [
    ['view', filePath, 'annotated', '--json'],
    ['view', filePath, 'annotated'],
    ['view', filePath, 'text', '--json'],
    ['view', filePath, 'text']
  ];

  let lastError = null;
  for (const args of attempts) {
    try {
      const output = await runOfficeCli(command, args, {
        timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS
      });
      const normalized = normalizeStructuredOutput(output);
      if (normalized.length >= 20) return normalized;
    } catch (error) {
      if (error?.code === 'ENOENT' || /ENOENT|not recognized|not found/i.test(error?.message || '')) {
        if (!options.runOfficeCli) unavailableCommands.add(command);
        return '';
      }
      lastError = error;
    }
  }

  if (lastError) {
    throw new Error(`OfficeCLI解析失败：${lastError.message}`);
  }
  return '';
}

export const __officeCliTestUtils = {
  collectStructuredText,
  normalizeStructuredOutput
};
