# 导出功能使用文档

## 功能概述

系统提供两种导出功能：
1. **法规导出** - 导出选中的法规文档（Word/Markdown格式）
2. **问答历史导出** - 导出指定时间范围的问答记录（Excel/CSV格式）

## 1. 法规导出

### 使用步骤

1. 进入"政策法规管理"页面
2. 在左侧法规树中，勾选需要导出的法规（支持多选）
3. 点击页面右上角的"导出选中"按钮
4. 在弹出的对话框中选择导出格式：
   - **Word (.docx)** - 适合打印和编辑
   - **Markdown (.md)** - 适合版本控制和在线阅读
5. 点击"确认导出"，浏览器将自动下载文件

### 导出内容

每条法规包含以下信息：
- 标题
- 类型（国家法规/内部法规）
- 分类
- 版本号
- 状态（生效中/已修订/已废止）
- 生效日期
- 修订说明（如有）
- 正文内容

### 限制说明

- 单次最多导出 **100条** 法规
- 仅导出完整法规（不包括条款级别的子条目）
- 导出时间取决于法规数量和内容长度，通常在30秒内完成

### Word格式说明

- 标题使用一级标题样式
- 元数据使用灰色小字显示
- 正文按段落分割，保持原有格式
- 法规之间使用分隔线区分

### Markdown格式说明

- 使用标准Markdown语法
- 标题使用 `##` 二级标题
- 元数据使用粗体标记
- 正文保持原有换行和格式

## 2. 问答历史导出

### 使用步骤

1. 进入"系统管理" → "问答统计"标签页
2. 在"导出问答历史"卡片中：
   - 选择时间范围（开始日期 - 结束日期）
   - 选择导出格式：
     - **CSV** - 适合Excel打开和数据分析
     - **Excel** - 适合直接在Excel中查看
3. 点击"导出历史"按钮
4. 浏览器将自动下载文件

### 导出内容

每条问答记录包含以下字段：
- 问题
- 答案
- 引用法规（多个法规用分号分隔）
- 响应时间（毫秒）
- 提问时间

### 限制说明

- 单次最多导出 **100条** 记录
- 必须指定时间范围
- 建议时间范围不超过30天，以确保导出速度

### CSV格式说明

- 使用UTF-8编码（带BOM），确保Excel正确显示中文
- 字段使用逗号分隔
- 包含引号的内容会自动转义
- 换行符会被替换为空格

### Excel格式说明

- 使用XML格式（.xls），兼容Excel 2003及以上版本
- 自动设置列宽和表头样式
- 响应时间字段为数值类型，方便统计分析

## 文件命名规则

### 法规导出

- Word格式：`regulations_export_YYYY-MM-DD-HHmmss.docx`
- Markdown格式：`regulations_export_YYYY-MM-DD-HHmmss.md`

### 问答历史导出

- CSV格式：`qa_history_开始日期_结束日期_YYYY-MM-DD-HHmmss.csv`
- Excel格式：`qa_history_开始日期_结束日期_YYYY-MM-DD-HHmmss.xls`

## 常见问题

### Q1: 导出的Word文档无法打开？

**A:** 确保使用Microsoft Word 2007或更高版本，或使用WPS Office、LibreOffice等兼容软件。

### Q2: CSV文件在Excel中显示乱码？

**A:** 文件已使用UTF-8 BOM编码，应该能正常显示。如果仍有问题：
1. 使用Excel的"数据" → "从文本/CSV"导入功能
2. 选择UTF-8编码
3. 或使用Excel格式导出

### Q3: 导出时提示"单次最多导出100条"？

**A:** 这是为了防止导出超大文件导致浏览器卡顿。建议：
- 分批导出
- 或使用时间范围筛选

### Q4: 导出的问答历史为空？

**A:** 检查以下几点：
- 确认选择的时间范围内有问答记录
- 确认时间范围格式正确（YYYY-MM-DD）
- 尝试扩大时间范围

### Q5: 导出速度很慢？

**A:** 导出速度取决于：
- 法规/记录数量
- 内容长度
- 服务器性能

建议：
- 减少单次导出数量
- 避免在高峰期导出
- 如果超过30秒未响应，刷新页面重试

## 技术说明

### 后端实现

- **法规导出**：使用 `docx` 库生成Word文档，Markdown使用字符串拼接
- **问答历史导出**：CSV使用UTF-8 BOM编码，Excel使用XML格式
- **流式处理**：大批量数据使用流式处理，避免内存溢出

### 前端实现

- 使用 `fetch` API 发送POST请求
- `responseType: 'blob'` 接收二进制数据
- 使用 `URL.createObjectURL` 创建下载链接
- 自动触发浏览器下载

### API接口

#### 导出法规

```
POST /api/knowledge/export-regulations
Content-Type: application/json

{
  "regulationIds": ["uuid1", "uuid2", ...],
  "format": "word" | "markdown"
}

Response: application/vnd.openxmlformats-officedocument.wordprocessingml.document
或 text/markdown
```

#### 导出问答历史

```
POST /api/knowledge/export-qa-history
Content-Type: application/json

{
  "startDate": "2024-01-01",
  "endDate": "2024-01-31",
  "format": "csv" | "excel"
}

Response: text/csv 或 application/vnd.ms-excel
```

## 更新日志

### v3.9 (2024-01-XX)

- 新增法规导出功能（Word/Markdown）
- 新增问答历史导出功能（Excel/CSV）
- 支持批量选择和导出
- 支持时间范围筛选
- 自动生成带时间戳的文件名

## 反馈与建议

如有问题或建议，请联系系统管理员。
