/**
 * OCR 服务
 * 调用 python ocr_text.py 对图片/PDF/DOCX 进行文字识别
 */
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OCR_SCRIPT = path.resolve(__dirname, '../../scripts/ocr_text.py');

/**
 * 调用 OCR 提取文字（支持图片、PDF、DOCX 等）
 * @param {string} filePath - 文件绝对路径
 * @param {number} timeoutMs - 超时毫秒数，默认 60000（1分钟）
 * @returns {Promise<string>} 提取的文字内容
 */
export async function extractText(filePath, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const args = [OCR_SCRIPT, filePath];
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const proc = spawn('python', args, {
      cwd: path.resolve(__dirname, '../../scripts'),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGTERM');
      reject(new Error(`OCR 超时（${timeoutMs}ms）: ${filePath}`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) return; // 已经 reject 了

      if (code !== 0) {
        console.error('[OCRService] 进程退出码异常:', code, stderr);
        reject(new Error(`OCR 进程异常退出（code=${code}）: ${stderr || filePath}`));
        return;
      }

      // 提取结果以 [错误] 开头的视为失败
      const trimmed = stdout.trim();
      if (trimmed.startsWith('[错误') || trimmed.startsWith('[OCR错误') || trimmed.startsWith('[不支持')) {
        console.warn('[OCRService] OCR 返回错误提示:', trimmed);
        reject(new Error(trimmed));
        return;
      }

      resolve(trimmed);
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (timedOut) return;
      console.error('[OCRService] 进程启动失败:', err.message);
      reject(new Error(`OCR 进程启动失败: ${err.message}`));
    });
  });
}

export default { extractText };
