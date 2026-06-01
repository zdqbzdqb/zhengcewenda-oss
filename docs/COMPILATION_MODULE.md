# 汇编录入模块规格

## 需求概述

在管理页面新增"汇编录入"Tab，与"法规导入"并列。用于管理员手动构建汇编结构、录入文件、生成知识库。

## 现有可复用能力

| 能力 | 位置 |
|------|------|
| Word/PDF/TXT 内容提取 | `backend/scripts/` OCR脚本 |
| 文件上传（multer）| `backend/routes/knowledge.js` |
| 知识库表 `knowledge_base` | MySQL `knowledge_base` 表 |
| 流程节点 `process_nodes` | MySQL `process_nodes` 表 |
| 链路生成 | `backend/services/knowledgeContextBuilder.js` `autoGenerateAllFlows()` |
| PDF原文查看 | 已有 `/uploads/` 静态服务 |
| 树状结构展示 | `Knowledge.vue` 左侧树 |

## 数据模型

### 新增表：`compilations`（汇编主表）
```sql
CREATE TABLE compilations (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,          -- 汇编名称，如"2026年法规汇编"
  description TEXT,
  status ENUM('draft','active','archived') DEFAULT 'draft',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

### 新增表：`compilation_nodes`（汇编树节点）
```sql
CREATE TABLE compilation_nodes (
  id VARCHAR(36) PRIMARY KEY,
  compilation_id VARCHAR(36) NOT NULL,
  parent_id VARCHAR(36) DEFAULT NULL,   -- NULL=根节点
  title VARCHAR(500) NOT NULL,           -- 节点名称
  node_type ENUM('folder','file') DEFAULT 'folder',
  sort_order INT DEFAULT 0,
  -- file 节点附加字段
  file_original_name VARCHAR(500) DEFAULT NULL,
  file_stored_name VARCHAR(500) DEFAULT NULL,  -- 存储文件名
  file_path VARCHAR(500) DEFAULT NULL,
  file_size BIGINT DEFAULT NULL,
  content_extracted LONGTEXT DEFAULT NULL,  -- 提取的文本内容
  content_text LONGTEXT DEFAULT NULL,       -- 纯文本（去格式）
  char_count INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (compilation_id) REFERENCES compilations(id) ON DELETE CASCADE
);
```

### 复用表
- `knowledge_base`：知识库条目（录入文件后生成）
- `process_nodes`：流程节点（链路生成后写入）

## 前端页面结构

### Tab: 汇编录入（Compilations.vue）
三步骤流程：

**Step 1 - 构建结构**
- 左侧：树编辑器（可增/删/重命名/拖拽节点）
  - 预设模板快速创建（"政府采购法规汇编"自动带默认结构）
- 右侧：选中节点详情编辑
- 支持节点类型：文件夹（structure node）/ 文件（file node）

**Step 2 - 录入文件**
- 左侧：只读的树结构（不可编辑，仅展示）
- 右侧：选中节点的详情 + 上传区域
  - 上传文件（拖拽或点击）：支持 .pdf .docx .doc .txt .md
  - 上传后自动提取内容（提取结果可编辑）
  - 支持批量上传
  - 文件挂在哪个节点下一目了然

**Step 3 - 生成知识库**
- 左侧：完整树预览（带文件图标）
- 右侧：
  - 选择要生成知识库的节点（勾选）
  - 点击"生成知识库条目"→ 调用后端处理每个 file 节点的内容，写入 `knowledge_base` 表
  - 可选：生成流程链路（调用 `autoGenerateAllFlows`）
  - PDF 查看按钮：直接打开 `/uploads/filename`

## 后端 API 设计

### 路由：`/api/compilations`

| 方法 | 路径 | 功能 |
|------|------|------|
| GET | `/` | 获取所有汇编列表 |
| POST | `/` | 创建新汇编 |
| GET | `/:id` | 获取汇编详情（含树） |
| PUT | `/:id` | 更新汇编信息 |
| DELETE | `/:id` | 删除汇编（含所有节点） |
| GET | `/:id/tree` | 获取汇编的完整树结构 |
| POST | `/:id/nodes` | 新增节点 |
| PUT | `/:id/nodes/:nodeId` | 更新节点 |
| DELETE | `/:id/nodes/:nodeId` | 删除节点 |
| POST | `/:id/nodes/:nodeId/upload` | 上传文件到节点（multer）|
| POST | `/:id/generate-kb` | 为所有 file 节点生成知识库条目 |
| GET | `/:id/nodes/:nodeId/pdf` | 获取文件的原始PDF路径（供前端打开）|

## 文件内容提取逻辑

复用于 `knowledge.js` 中的 `extractText`：
1. PDF/DOCX/DOC → Python OCR脚本
2. TXT/MD → 直接读取
3. 提取结果存入 `content_extracted`
4. 纯文本版本存入 `content_text`（去除格式符号）

## 树结构预设模板

"政府采购法规汇编"默认结构（与现有 8 部分结构一致）：
```
第1部分/物资服务采购
  ├─ (一)综合管理
  ├─ (二)需求管理
  ├─ (三)采购方式
  ├─ (四)评审专家
  ├─ (五)合同管理
  ├─ (六)质疑投诉
  ├─ (七)监督检查
  └─ (八)法律责任
第2部分/工程采购
  ├─ 综合管理
  ├─ ...(7项)
第3部分/应急采购
...
（共8部分，部分有括号子级，部分直接文件）
```

## 文件清单

- `backend/src/routes/compilations.js` - 新路由
- `backend/src/services/compilationService.js` - 业务逻辑
- `frontend/src/views/Compilations.vue` - 新Tab页面
- `database/add_compilation_tables.sql` - 建表SQL
- 修改 `Admin.vue` - 加入新Tab
- 修改 `backend/src/index.js` - 注册新路由
