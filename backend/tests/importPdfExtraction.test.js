import { describe, expect, test } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { extractFileContent } from '../src/routes/import.js';

describe('import upload PDF extraction', () => {
  test('extracts text from PDF without requiring Python OCR', async () => {
    const originalPythonPath = process.env.PYTHON_PATH;
    process.env.PYTHON_PATH = 'definitely-not-a-python-command';

    try {
      const pdfDir = path.resolve('..', 'guojiafagui');
      const pdfName = fs.readdirSync(pdfDir).find((name) => (
        name.toLowerCase().endsWith('.pdf') &&
        name.includes('\u4e2d\u534e\u4eba\u6c11\u5171\u548c\u56fd\u653f\u5e9c\u91c7\u8d2d\u6cd5')
      ));

      expect(pdfName).toBeTruthy();

      const text = await extractFileContent(path.join(pdfDir, pdfName), '.pdf');

      expect(text.length).toBeGreaterThan(1000);
      expect(text).toContain('\u653f\u5e9c\u91c7\u8d2d\u6cd5');
    } finally {
      if (originalPythonPath === undefined) {
        delete process.env.PYTHON_PATH;
      } else {
        process.env.PYTHON_PATH = originalPythonPath;
      }
    }
  }, 15000);

  test('does not treat OCR error output as imported text', async () => {
    const originalPythonPath = process.env.PYTHON_PATH;
    const badPdfPath = path.join(os.tmpdir(), `bad-import-${Date.now()}.pdf`);
    fs.writeFileSync(badPdfPath, 'not a real pdf');

    try {
      await expect(extractFileContent(badPdfPath, '.pdf')).rejects.toThrow(/PDF文字提取失败|OCR错误|文字提取/);
    } finally {
      fs.unlinkSync(badPdfPath);
      if (originalPythonPath === undefined) {
        delete process.env.PYTHON_PATH;
      } else {
        process.env.PYTHON_PATH = originalPythonPath;
      }
    }
  }, 15000);
});
