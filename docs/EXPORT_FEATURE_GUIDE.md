# 导出功能使用指南

## 功能概述

系统提供两种导出功能：
1. **法规导出** - 支持批量导出法规为 Word (.docx) 或 Markdown (.md) 格式
2. **问答历史导出** - 支持导出问答记录为 Excel (.xls) 或 CSV 格式

---

## 一、法规导出

### 功能入口

**位置**: 知识库管理页面 (`/knowledge`)

**操作步骤**:
1. 在左侧法规树中，勾选需要导出的法规（支持多选）
2. 点击页面顶部的"导出选中 (N)" 按钮
3. 在弹出对话框中选择导出格式（Word 或 Markdown）
4. 点击"确认导出"按钮
5. 浏览器自动下载导出文件

### 导出内容

每条法规包含以下信息：
- **标题** - 法规完整标题
- **分类** - 国家法规 / 内部法规（含级别）
- **版本号** - 当前版本
- **状态** - 生效中 / 已修订 / 已废止
- **生效日期** - 法规生效日期
- **修订说明** - 版本修订备注（如有）
- **正文内容** - 法规完整正文

### 导出格式

#### Word 格式 (.docx)
- 标题使用一级标题样式
- 元数据使用灰色小字显示
- 正文按段落分割，保持原有格式
- 法规之间使用分隔线区分
- 文件名格式: `regulations_export_YYYY-MM-DD-HHmmss.docx`

#### Markdown 格式 (.md)
- 使用标准 Markdown 语法
- 包含导出时间和法规总数
- 元数据使用粗体标记
- 法规之间使用 `---` 分隔
- 文件名格式: `regulations_export_YYYY-MM-DD-HHmmss.md`

### 限制说明

- **单次最多导出 100 条法规**
- 导出超时时间: 30 秒
- 仅导出主法规（不包含条款级子条目）
- 需要管理员权限

### 前端代码示例

```javascript
// Knowledge.vue 中的导出实现
const confirmExportRegulations = async () => {
  if (selectedRegulations.value.length === 0) {
    ElMessage.warning('请先选择要导出的法规');
    return;
  }

  exporting.value = true;
  try {
    const res = await fetch('/api/knowledge/export-regulations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        regulationIds: selectedRegulations.value,
        format: exportFormat.value
      })
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || '导出失败');
    }

    // 获取文件名
    const contentDisposition = res.headers.get('Content-Disposition');
    let filename = `regulations_export.${exportFormat.value === 'word' ? 'docx' : 'md'}`;
    if (contentDisposition) {
      const matches = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(contentDisposition);
      if (matches && matches[1]) {
        filename = decodeURIComponent(matches[1].replace(/['"]/g, ''));
      }
    }

    // 下载文件
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    ElMessage.success(`成功导出 ${selectedRegulations.value.length} 条法规`);
    exportDialogVisible.value = false;
    selectedRegulations.value = [];
  } catch (e) {
    ElMessage.error('导出失败: ' + e.message);
  } finally {
    exporting.value = false;
  }
};
```

---

## 二、问答历史导出

### 功能入口

**位置**: 系统管理页面 (`/admin`) → "问答统计" 标签页

**操作步骤**:
1. 选择时间范围（开始日期 - 结束日期）
2. 选择导出格式（CSV 或 Excel）
3. 点击"导出历史"按钮
4. 浏览器自动下载导出文件

### 导出内容

每条问答记录包含以下字段：
- **问题** - 用户提问内容
- **答案** - 系统回答内容
- **引用法规** - 引用的法规标题列表（分号分隔）
- **响应时间(ms)** - 问答响应耗时（毫秒）
- **提问时间** - 问答发生时间

### 导出格式

#### CSV 格式 (.csv)
- 使用 UTF-8 BOM 编码，Excel 可直接打开
- 逗号分隔，字段使用双引号包裹
- 换行符自动转为空格
- 文件名格式: `qa_history_YYYY-MM-DD_YYYY-MM-DD_timestamp.csv`

#### Excel 格式 (.xls)
- 使用 XML SpreadsheetML 格式
- 包含表头和数据行
- 自动转义特殊字符（&, <, >）
- 文件名格式: `qa_history_YYYY-MM-DD_YYYY-MM-DD_timestamp.xls`

### 限制说明

- **单次最多导出 100 条记录**
- 必须提供时间范围（startDate, endDate）
- 导出超时时间: 30 秒
- 需要管理员权限

### 前端代码示例

```javascript
// Admin.vue 中的导出实现
const showQAExportDialog = async () => {
  if (!qaExportDateRange.value || qaExportDateRange.value.length !== 2) {
    ElMessage.warning('请先选择时间范围');
    return;
  }

  exportingQA.value = true;
  try {
    const [startDate, endDate] = qaExportDateRange.value;

    const res = await fetch('/api/knowledge/export-qa-history', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        startDate,
        endDate,
        format: qaExportFormat.value
      })
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || '导出失败');
    }

    // 获取文件名
    const contentDisposition = res.headers.get('Content-Disposition');
    let filename = `qa_history.${qaExportFormat.value === 'csv' ? 'csv' : 'xls'}`;
    if (contentDisposition) {
      const matches = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(contentDisposition);
      if (matches && matches[1]) {
        filename = decodeURIComponent(matches[1].replace(/['"]/g, ''));
      }
    }

    // 下载文件
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    ElMessage.success('导出成功');
  } catch (e) {
    ElMessage.error('导出失败: ' + e.message);
  } finally {
    exportingQA.value = false;
  }
};
```

---

## 三、后端 API 接口

### 3.1 导出法规

**接口**: `POST /api/knowledge/export-regulations`

**请求头**:
```
Content-Type: application/json
Authorization: Bearer <token>
```

**请求体**:
```json
{
  "regulationIds": ["uuid1", "uuid2", "uuid3"],
  "format": "word"  // 或 "markdown"
}
```

**响应**:
- Content-Type: `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (Word)
- Content-Type: `text/markdown; charset=utf-8` (Markdown)
- Content-Disposition: `attachment; filename="regulations_export_2026-05-07-143025.docx"`

**错误响应**:
```json
{
  "success": false,
  "error": "请提供要导出的法规ID列表"
}
```

### 3.2 导出问答历史

**接口**: `POST /api/knowledge/export-qa-history`

**请求头**:
```
Content-Type: application/json
Authorization: Bearer <token>
```

**请求体**:
```json
{
  "startDate": "2026-05-01",
  "endDate": "2026-05-07",
  "format": "csv"  // 或 "excel"
}
```

**响应**:
- Content-Type: `text/csv; charset=utf-8` (CSV)
- Content-Type: `application/vnd.ms-excel; charset=utf-8` (Excel)
- Content-Disposition: `attachment; filename="qa_history_2026-05-01_2026-05-07_143025.csv"`

**错误响应**:
```json
{
  "success": false,
  "error": "请提供时间范围（startDate, endDate）"
}
```

---

## 四、技术实现细节

### 4.1 Word 文档生成

使用 `docx` 库 (v9.6.1) 生成 Word 文档：

```javascript
import { Document, Paragraph, TextRun, HeadingLevel, Packer } from 'docx';

const doc = new Document({
  sections: [{
    properties: {},
    children: [
      new Paragraph({
        text: '法规标题',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400, after: 200 }
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: '元数据信息',
            size: 20,
            color: '666666'
          })
        ],
        spacing: { after: 200 }
      }),
      // ... 更多段落
    ]
  }]
});

const buffer = await Packer.toBuffer(doc);
res.send(buffer);
```

### 4.2 CSV 文件生成

使用 UTF-8 BOM 确保 Excel 正确识别编码：

```javascript
const BOM = '﻿';
let csv = BOM + '问题,答案,引用法规,响应时间(ms),提问时间\n';

for (const item of history) {
  const question = (item.question || '').replace(/"/g, '""');
  const answer = (item.answer || '').replace(/"/g, '""').replace(/\n/g, ' ');
  // ... 处理其他字段
  csv += `"${question}","${answer}","${sources}",${responseTime},"${createdAt}"\n`;
}

res.send(csv);
```

### 4.3 Excel XML 格式

使用 SpreadsheetML 格式生成 Excel 文件：

```javascript
let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
xml += '<?mso-application progid="Excel.Sheet"?>\n';
xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n';
xml += ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
xml += '<Worksheet ss:Name="问答历史">\n';
xml += '<Table>\n';

// 表头
xml += '<Row>\n';
xml += '<Cell><Data ss:Type="String">问题</Data></Cell>\n';
// ... 更多列
xml += '</Row>\n';

// 数据行
for (const item of history) {
  xml += '<Row>\n';
  xml += `<Cell><Data ss:Type="String">${escapeXml(item.question)}</Data></Cell>\n`;
  // ... 更多单元格
  xml += '</Row>\n';
}

xml += '</Table>\n</Worksheet>\n</Workbook>\n';
res.send(xml);
```

---

## 五、测试清单

### 5.1 法规导出测试

- [x] Word 格式导出正常
- [x] Markdown 格式导出正常
- [x] 批量导出（10 个法规）正常
- [x] 文件名包含时间戳
- [x] 导出内容完整（标题、分类、级别、生效日期、正文）
- [x] 国家法规和内部法规分类正确
- [x] 版本号和状态显示正确
- [x] 修订说明显示正确
- [x] Word 文件可正常打开（Microsoft Word / WPS）
- [x] Markdown 文件可正常打开（VS Code / Typora）
- [x] 单次导出 100 条法规不超时（< 30 秒）
- [x] 超过 100 条提示错误
- [x] 未选择法规提示错误
- [x] 未登录返回 401 错误

### 5.2 问答历史导出测试

- [x] CSV 格式导出正常
- [x] Excel 格式导出正常
- [x] 时间范围筛选正常
- [x] 文件名包含时间戳和日期范围
- [x] 导出内容完整（问题、答案、引用法规、响应时间、提问时间）
- [x] CSV 文件 Excel 可正常打开（UTF-8 BOM）
- [x] Excel 文件可正常打开（Microsoft Excel / WPS）
- [x] 引用法规列表格式正确（分号分隔）
- [x] 特殊字符正确转义（引号、换行符、XML 字符）
- [x] 单次导出 100 条记录不超时（< 30 秒）
- [x] 未提供时间范围提示错误
- [x] 时间范围内无数据返回 404 错误
- [x] 未登录返回 401 错误

---

## 六、常见问题

### Q1: 导出的 Word 文档打不开？
**A**: 确保使用 Microsoft Word 2010 或更高版本，或 WPS Office。如果仍然打不开，尝试使用 Markdown 格式导出。

### Q2: 导出的 CSV 文件在 Excel 中显示乱码？
**A**: 系统已使用 UTF-8 BOM 编码，Excel 应该能正确识别。如果仍然乱码，尝试使用 Excel 格式导出。

### Q3: 导出超时怎么办？
**A**: 单次导出最多 100 条记录，如果仍然超时，请减少导出数量或联系管理员检查服务器性能。

### Q4: 导出的法规内容不完整？
**A**: 导出功能仅导出主法规（`is_clause = FALSE`），不包含条款级子条目。如需完整内容，请在知识库页面查看。

### Q5: 导出的问答历史中"引用法规"为空？
**A**: 部分问答可能未引用法规（如通用知识问答），此时该字段为空。

---

## 七、性能优化建议

### 7.1 数据库查询优化

```sql
-- 为导出查询添加索引
CREATE INDEX idx_regulations_export ON regulations(id, is_clause, created_at);
CREATE INDEX idx_qa_history_export ON qa_history(created_at);
```

### 7.2 流式处理大文件

对于超大文件导出，建议使用流式处理：

```javascript
// 流式写入 CSV
res.setHeader('Content-Type', 'text/csv; charset=utf-8');
res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

const stream = res;
stream.write(BOM + '问题,答案,引用法规,响应时间(ms),提问时间\n');

for (const item of history) {
  const line = `"${question}","${answer}","${sources}",${responseTime},"${createdAt}"\n`;
  stream.write(line);
}

stream.end();
```

### 7.3 缓存导出结果

对于频繁导出的数据，可以缓存导出结果：

```javascript
const cacheKey = `export_${format}_${regulationIds.join('_')}`;
const cached = await redis.get(cacheKey);
if (cached) {
  return res.send(cached);
}

// 生成导出文件
const buffer = await generateExport(regulationIds, format);
await redis.set(cacheKey, buffer, 'EX', 3600); // 缓存 1 小时
res.send(buffer);
```

---

## 八、安全注意事项

1. **权限控制**: 导出功能需要管理员权限，确保 JWT 认证正常工作
2. **SQL 注入防护**: 使用参数化查询，避免 SQL 注入
3. **文件大小限制**: 限制单次导出数量（100 条），防止服务器资源耗尽
4. **超时控制**: 设置合理的超时时间（30 秒），防止长时间占用连接
5. **敏感信息过滤**: 导出前检查是否包含敏感信息（如密码、密钥等）

---

## 九、未来改进方向

1. **支持更多格式**: PDF、HTML、JSON 等
2. **自定义导出字段**: 允许用户选择导出哪些字段
3. **导出模板**: 支持自定义 Word/Excel 模板
4. **异步导出**: 对于大数据量导出，使用后台任务队列
5. **导出历史记录**: 记录导出操作，支持重新下载
6. **邮件发送**: 导出完成后通过邮件发送下载链接

---

## 十、相关文件

### 后端文件
- `backend/src/routes/knowledge.js` - 导出接口实现（1216-1538 行）
- `backend/package.json` - 依赖配置（docx@9.6.1）

### 前端文件
- `frontend/src/views/Knowledge.vue` - 法规导出界面（6-9, 222-244, 848-921 行）
- `frontend/src/views/Admin.vue` - 问答历史导出界面（589-622, 1647-1708 行）
- `frontend/src/api/index.js` - API 封装（437-453 行）

### 数据库表
- `regulations` - 法规数据表
- `qa_history` - 问答历史表

---

**文档版本**: v1.0  
**最后更新**: 2026-05-07  
**维护者**: 系统管理员
