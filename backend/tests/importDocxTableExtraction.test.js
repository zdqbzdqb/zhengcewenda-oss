import { describe, expect, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { extractFileContent } from '../src/routes/import.js';

function makeText(text) {
  return `<w:r><w:t>${text}</w:t></w:r>`;
}

function makeParagraph(text) {
  return `<w:p>${makeText(text)}</w:p>`;
}

function makeCell(text) {
  return `<w:tc><w:p>${makeText(text)}</w:p></w:tc>`;
}

function makeRow(cells) {
  return `<w:tr>${cells.map(makeCell).join('')}</w:tr>`;
}

function makeDocx(filePath) {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${makeParagraph('\u7b2c\u4e00\u7ae0 \u7ecf\u8d39\u9650\u989d\u6807\u51c6')}
    <w:tbl>
      ${makeRow(['\u91c7\u8d2d\u7c7b\u578b', '\u91c7\u8d2d\u9650\u989d\u6807\u51c6', '\u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6', '\u529e\u7406\u8def\u5f84'])}
      ${makeRow(['\u8d27\u7269', '50\u4e07\u5143', '200\u4e07\u5143', '\u8fbe\u5230\u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6\u7684\u5e94\u516c\u5f00\u62db\u6807'])}
      ${makeRow(['\u670d\u52a1', '30\u4e07\u5143', '100\u4e07\u5143', '\u672a\u8fbe\u5230\u7684\u6309\u5185\u63a7\u5236\u5ea6\u6267\u884c'])}
    </w:tbl>
  </w:body>
</w:document>`;
  const zip = new AdmZip();
  zip.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'));
  zip.addFile('word/document.xml', Buffer.from(documentXml, 'utf8'));
  zip.writeZip(filePath);
}

describe('import upload DOCX table extraction', () => {
  test('preserves table rows and expands header-value pairs for retrieval', async () => {
    const docxPath = path.join(os.tmpdir(), `table-import-${Date.now()}.docx`);
    makeDocx(docxPath);

    try {
      const text = await extractFileContent(docxPath, '.docx');

      expect(text).toContain('\u3010\u8868\u683c1\u3011');
      expect(text).toContain('\u91c7\u8d2d\u9650\u989d\u6807\u51c6');
      expect(text).toContain('\u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6');
      expect(text).toContain('\u8868\u683c1\u7b2c1\u884c');
      expect(text).toContain('\u91c7\u8d2d\u7c7b\u578b=\u8d27\u7269');
      expect(text).toContain('\u516c\u5f00\u62db\u6807\u6570\u989d\u6807\u51c6=200\u4e07\u5143');
    } finally {
      fs.unlinkSync(docxPath);
    }
  });
});
