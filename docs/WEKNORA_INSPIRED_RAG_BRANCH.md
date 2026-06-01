# WeKnora 启发式 RAG 改造分支说明

分支：`feature/weknora-inspired-rag`

本分支在不改变 `master` 已提交稳定版本的前提下，参考 Tencent WeKnora 的知识库构建和智能问答架构思路，做一版适合本项目、可离线内网部署的实验性改造。

参考项目：

- https://github.com/Tencent/WeKnora
- WeKnora 使用 MIT License。本分支当前以架构借鉴和自有实现为主，没有直接并入其 Go 服务代码。

## 改造目标

本分支重点解决三个问题：

1. 法规导入后不再只按原有条款粗粒度存储，而是构建更适合检索的知识块索引。
2. 智能问答检索不再只依赖 BM25 条款命中，而是融合条款证据和父子知识块证据。
3. 保持公司内网离线部署友好，不强依赖外部云服务、向量数据库或联网能力。

## 借鉴点

### 1. 自适应分块

新增自适应分块器：

`backend/src/services/adaptiveChunker.js`

它会根据文本结构自动选择分块策略：

- 优先识别 Markdown 标题。
- 识别法规常见结构，例如“第一章”“第一条”。
- 识别编号标题、分页符、分隔线等弱结构。
- 如果结构识别失败，回退到递归分隔符切分。

这样做的目的，是让法规、制度、操作规程、内部采购文件等不同格式的材料，都能形成相对稳定的知识块。

### 2. 父子分块

新增父子分块机制：

- 父块保留较完整的上下文。
- 子块用于更精确地检索命中。
- 回答时优先把命中的子块扩展到父块，降低“片段过碎导致回答偏差”的风险。

这对政策问答很重要，因为很多法规条文单独看不完整，必须带上章、节、上下文才能避免误答。

### 3. 可重建知识块索引

新增表：

`knowledge_chunks`

关键字段：

- `regulation_id`：对应完整法规或制度文件。
- `parent_chunk_id`：子块关联的父块。
- `chunk_type`：`parent_text` 或 `text`。
- `context_header`：章节或标题上下文。
- `start_pos` / `end_pos`：原文位置。
- `token_estimate`：粗略 token 估计。
- `metadata`：分块策略、文档画像、诊断信息等。

初始化脚本已更新：

`backend/scripts/init-db.js`

运行时导入也会自动创建表：

`backend/src/services/knowledgeChunkRepository.js`

### 4. 混合检索与 RRF 融合

新增混合检索器：

`backend/src/services/hybridPolicyRetriever.js`

当前策略：

- 保留原有 BM25 条款检索。
- 增加 `knowledge_chunks` 关键词检索。
- 使用类似 Reciprocal Rank Fusion 的方式融合条款证据和知识块证据。
- 问答 Agent 在最终重排前接入混合证据。

接入位置：

`backend/src/services/lawQAAgent.js`

### 5. 离线部署友好

本分支没有强制引入 Qdrant、Milvus、Redis、对象存储或外部云服务。

默认仍然基于：

- Node.js
- MySQL
- 本地 Ollama 或公司内网 LLM API

后续如果公司算力中心提供 embedding 或 rerank 服务，可以在这个分支上继续扩展向量检索通道，但不是当前版本的硬依赖。

## 新增脚本

对现有法规重建知识块：

```bash
node backend/scripts/migrate_weknora_inspired_chunks.mjs
```

从 `guojiafagui` 目录中的 PDF 原文重建知识块：

```bash
node backend/scripts/rebuild_pdf_knowledge_chunks.mjs --clear-all-chunks
```

这个脚本用于替代“从条款级老数据反推知识块”的临时方案。它会：

- 读取 `guojiafagui/*.pdf`。
- 用 `pdf-parse` 抽取 PDF 全文。
- 为每份 PDF 生成稳定的 `pdf-*` 文档 ID。
- 将完整法规文本写入 `regulations`，`is_clause = false`。
- 使用自适应父子分块构建 `knowledge_chunks`。
- 传入 `--clear-all-chunks` 时，先清空旧知识块，避免和老的 626 条碎片索引混杂。

只预览 PDF 抽取情况，不写数据库：

```bash
node backend/scripts/rebuild_pdf_knowledge_chunks.mjs --dry-run
```

抽样审计 PDF 重建后的知识块质量：

```bash
node backend/test_pdf_chunk_rebuild_audit.mjs
```

常用环境变量：

```bash
KB_CHUNK_STRATEGY=auto
KB_ENABLE_PARENT_CHILD=true
KB_PARENT_CHUNK_SIZE=3600
KB_CHILD_CHUNK_SIZE=520
KB_CHILD_CHUNK_OVERLAP=80
KB_RRF_K=60
KB_RRF_BM25_WEIGHT=0.85
KB_RRF_CHUNK_WEIGHT=1.15
```

## 新增接口

分块预览接口：

```http
POST /api/import/chunker/preview
Authorization: Bearer <token>
Content-Type: application/json

{
  "text": "第一章 总则\n第一条 ...",
  "config": {
    "strategy": "auto",
    "enableParentChild": true
  }
}
```

返回内容包括：

- 文档画像 `profile`
- 选中的分块策略 `selectedStrategy`
- 策略诊断 `diagnostics`
- 父块和子块预览

## 当前状态

2026-05-09 最新进展：

- 已清空旧知识库内容，并使用 `guojiafagui` 目录中的国家采购法规 PDF 走新的 PDF 导入和知识构建流程重建。
- 当前重建结果：10 份父级法规文档、639 条法规条款、82 个父块、219 个子块、782 个 Wiki 页面。
- 当前轻量图谱结果：23 个实体、823 条实体关系、4816 条 chunk/wiki 关联、4830 条图边。
- 已通过 `ollama pull qwen3-embedding:8b` 拉取本地真实 embedding 模型，Ollama `/api/embed` 返回 4096 维向量。
- 已用 `KB_EMBEDDING_PROVIDER=api` 和 `LLM_EMBED_MODEL=qwen3-embedding:8b` 重建向量索引，`kb_embeddings` 中 `qwen3-embedding:8b` 为 1001 条 ready、0 条 failed。
- 问答日志中出现 `HybridRetriever fused evidence`，且包含 `dense_policy_wiki`、`policy_wiki`、`chunks`，说明当前 UI 问答已经进入新混合检索链路。
- 对流程/采购方式类问题已限制图谱召回，避免图谱中的场景页污染采购方式判断；特殊情形、政策查询等问题仍可使用 Wiki/图谱证据。
- 已修复引导式问答中“无应急、涉密、进口、单一来源等特殊情形”被误识别为肯定特殊情形的问题。
- 已修复引导式面板提交时同一组结构化条件被重复拼接的问题。
- Win11 离线包已在目标环境完成移植验证：数据库导入以 `import-database-xampp.bat` 为推荐路径；phpMyAdmin 分片 SQL 仅作为兜底方案，因为大体积 SQL 仍可能受上传大小、执行时间或浏览器请求限制影响。
- 2026-05-11 本体修复：
  - 修复管理员在流程图节点详情中编辑任意字段后，节点 `category`、`sort_order` 等链路归属字段被全量更新覆盖为空，导致节点从当前采购类型/采购方式链路中消失的问题。
  - 已恢复本地库中被该问题影响的 `it-003` 节点，目前 `method-invited_bidding` 链路恢复为 12 个节点。
  - 修复流程图节点详情中 `产出文档`、`常见问题`、`所需资料/材料` 对字符串数组、对象数组、JSON 字符串和中文字段对象的兼容显示，避免目标机出现“只有图标/序号、没有名称”的显示问题。

已完成：

- 自适应分块器
- 父子分块
- `knowledge_chunks` 存储
- 法规导入接入知识块索引
- 现有法规知识块重建脚本
- BM25 + 知识块 RRF 混合检索
- 问答 Agent 接入混合证据
- Policy Wiki Lite：法规总览、章节页、主题页、场景页和条文解释页
- `kb_embeddings` 向量缓存与 dense 检索融合
- `kb_entities` / `kb_relations` / `kb_chunk_entities` / `kb_graph_edges` 轻量图谱
- GraphRAG Lite：按问题实体和一跳关系召回 Wiki/Chunk 证据，并进入 RRF 融合
- 30 条采购问答回归样本
- 知识库索引管理面板
- 混合检索诊断接口和诊断面板
- qwen3-embedding:8b 本地真实向量召回验证
- 引导式问答特殊情形否定识别
- Win11 离线包 bat 导入路径验证
- 流程图节点详情编辑的部分更新保护和回归测试
- 流程图节点详情列表字段兼容显示

已验证：

- `node .\backend\test_adaptive_chunker.mjs`
- `node .\backend\test_policy_tagger.mjs`
- `node .\backend\test_question_router.mjs`
- `node .\backend\test_policy_retrieval_planner.mjs`
- `node .\backend\test_policy_graph_retrieval.mjs`
- `node .\backend\test_regression_eval_set.mjs`
- `node .\backend\test_pdf_chunk_rebuild_audit.mjs`
- `node .\backend\test_slot_extractor.mjs`
- `node .\backend\test_rule_engine.mjs`
- `npm test -- processNodeUpdates.test.js`
- 后端核心模块 import 烟测
- `node --check backend\src\routes\processes.js`
- `frontend` 下 `npm.cmd run build`

当前测试知识库构建命令：

```bash
KB_EMBEDDING_PROVIDER=api \
LLM_EMBED_MODEL=qwen3-embedding:8b \
node backend/scripts/rebuild_pdf_knowledge_chunks.mjs --clear-all-chunks --build-embeddings --build-graph
```

如只重建向量：

```bash
KB_EMBEDDING_PROVIDER=api \
LLM_EMBED_MODEL=qwen3-embedding:8b \
node backend/scripts/build_knowledge_embeddings.mjs --force
```

## 后续建议

适合继续推进的方向：

- 继续优化 PDF/Word 解析清洗，减少目录、页眉页脚、断行和无意义短块进入主召回。
- 将当前规则生成的 Wiki Lite 升级为可由内网 LLM 整理、校验和互链的 Policy Wiki Agent。
- 接入公司内部 embedding API 后，将 `qwen3-embedding:8b` 的本地 Ollama 配置切换为公司算力中心内网 API。
- 接入 Qdrant 后把 MySQL 向量表降级为元数据和 point id 映射。
- 接入 Neo4j 后把轻量图谱同步为正式 GraphRAG 图谱。
- 增加轻量 rerank 模型或 LLM 证据评分器。
- 建立更严格的条款证据与父子块同源合并策略，减少引用重复。
- 针对公司内部采购法规，补充一批真实问答测试集，用于评估检索命中率、引用准确率和回答稳定性。

## 2026-05-12 问答与导入增强

本轮在 WeKnora-inspired RAG 分支上继续增强知识库问答和文档导入：

- `off-topic` 判断后移：路由初判非采购相关时，会先执行知识库粗筛；只要知识库命中可靠政策证据，就转入 `policy_lookup` 或 `risk_check` 继续检索回答。
- 内部制度细则识别增强：针对“价格虚高问题处理”“追缴款项”“调查核实”“从轻处理”“加重处理”“拒不缴付”等内部采购制度短语，补充路由、意图分析和检索扩展。
- DOCX 导入接入 iOfficeAI/OfficeCLI 可选增强层：优先尝试 OfficeCLI 的结构化 `view` 输出；不可用时自动回退到内置 DOCX XML 表格解析和 mammoth。
- 新增回归测试覆盖内部制度路由、off-topic 知识库提升、OfficeCLI DOCX 解析适配、PDF/DOCX 导入和流程节点更新。

离线部署仍不强依赖 OfficeCLI。目标机没有 OfficeCLI 时，系统保持原有导入链路；如目标机另行准备 OfficeCLI，可通过 `OFFICECLI_PATH` 启用。

## 2026-05-14 链路页内网终端兼容修复

针对部分国产化终端或国产浏览器访问内网部署服务时，链路流程图页面出现“节点区域和节点详情区域高度异常变短、下方留出大量空白”的问题，本轮对 `frontend/src/views/ProcessFlow.vue` 做了兼容性修复：

- 将页面主容器从 `height: calc(100dvh - 100px)` 改为 `min-height: calc(100vh - 100px)`，避免旧内核或国产浏览器对 `dvh` 支持不完整导致高度计算异常。
- 为流程图、Vue Flow 画布、导图、列表区补充明确的 `min-height` 和 `100vh` 高度兜底，减少嵌套 flex + 百分比高度在目标机上塌陷的概率。
- 将节点详情、编辑表单和右侧详情栏的最大高度统一改为基于 `100vh` 的计算，长内容进入面板内部滚动，不再把显示区压得过短。
- 已通过 `npm run build` 验证，后续离线包会携带修复后的前端构建产物。
