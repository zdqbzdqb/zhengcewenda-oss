# WeKnora 全量集成改造计划

## 1. 当前判断

现在项目已经借鉴了 WeKnora 的一部分思路：自适应分块、父子块、Wiki Lite、BM25 + 知识块融合检索、少量场景页和确定性回答。但体验仍然差，根因不是“少补几个场景”，而是知识库底座还没有真正形成 WeKnora 那种完整闭环：

- 导入层仍以法规原文和条款拆分为中心，Wiki、图谱、向量只是附加层。
- 智能知识页目前是规则挖掘生成，缺少 LLM 主动整理、互链、摘要、问答意图覆盖。
- 没有真正的向量数据库和 embedding 流水线，语义召回能力弱。
- 没有实体关系图谱、Chunk 图谱和多跳检索，复杂场景只能靠关键词。
- 问答链路仍是“路由 + 检索 + 回答”，不是 WeKnora 的 Quick Q&A / Agent / Wiki / GraphRAG 协同。
- 管理界面还没有提供知识构建质量评估、召回测试、图谱预览、失败重建等能力。

所以，下一阶段不应该继续“问一个补一个”，而是把 WeKnora 的知识库构建和问答架构当成目标架构，分阶段替换我们现在的简化实现。

### 1.1 2026-05-09 阶段进展

截至 2026-05-09，分支已经从“方案设计”推进到可运行的 WeKnora-inspired 版本：

- 已用 `guojiafagui` 下国家法规 PDF 重新跑通导入构建流程，形成 10 份父级法规文档、639 条法规条款、82 个父块、219 个子块、782 个 Wiki 页面。
- 已构建轻量图谱：23 个实体、823 条实体关系、4816 条 chunk/wiki 关联、4830 条图边。
- 已拉取并验证 `qwen3-embedding:8b`，真实 embedding 为 4096 维；`kb_embeddings` 中该模型 1001 条 ready、0 条 failed。
- 问答链路已能融合 BM25、dense、Wiki、chunks；日志可见 `HybridRetriever fused evidence`、`dense_policy_wiki`、`policy_wiki` 等来源。
- 已增加索引管理和混合检索诊断能力，便于后续观察“为什么命中这些证据”。
- 已限制流程/采购方式类问题的图谱召回污染，图谱优先服务特殊情形、政策解释、风险合规等问题。
- 已修复引导式问答中否定特殊情形误判和结构化条件重复拼接问题。

这个阶段说明：新链路已经不是旧版预制回答，但距离“完整移植 WeKnora 知识库构建和问答体系”仍有差距。下一步重点应从“能召回”转向“高质量构建、高质量 Wiki、可解释召回和稳定回答”。

## 2. WeKnora 值得吸收的核心能力

根据 WeKnora README 和公开架构说明，它的核心不是单个 RAG 功能，而是一套模块化知识系统：

- 知识库类型：FAQ、Document、Wiki。
- 导入来源：文件、URL、文件夹、在线条目，支持多格式文档。
- 检索策略：BM25 sparse、dense retrieval、GraphRAG、parent-child chunking、多维索引。
- Wiki Mode：由 Agent 从原始文档生成结构化、互链的 Markdown Wiki 页面，并带 Wiki Browser 和 Wiki Knowledge Graph。
- Agent Mode：ReAct Agent，可编排知识检索、工具调用、Web Search、多轮推理。
- 模型管理：LLM、Embedding、不同知识库策略可配置，支持 Ollama 和 OpenAI-compatible API。
- 图谱：Neo4j GraphRAG 可选，支持实体、关系、Chunk 图谱、多跳查询、图谱可视化。
- 任务系统：异步解析、重解析、任务状态、可观测性。

本项目的目标不是照搬全部 SaaS/多租户能力，而是把适合内网离线部署的知识库构建、检索和问答内核完整吸收。

## 3. 总体集成路线

推荐采用“内核重构 + 可选 WeKnora sidecar”的双轨方案。

### 方案 A：直接接入 WeKnora Sidecar

把 WeKnora 作为独立服务部署在内网，项目通过 REST API 调用其导入、检索、问答、Wiki、GraphRAG 能力。

优点：
- 最接近 WeKnora 原生能力。
- 后续可跟随 WeKnora 升级。
- 图谱、向量、Wiki、Agent 不必全部自己重写。

缺点：
- 技术栈变复杂：本项目 Node/Vue/MySQL，WeKnora 是独立后端和配套依赖。
- 权限、知识库、文件、用户会出现两套数据模型。
- 离线环境部署和运维成本更高。

### 方案 B：完全移植思想，继续自研 Node 内核

不运行 WeKnora 服务，只把其方法在当前 Node 后端中重写。

优点：
- 数据模型和业务权限最统一。
- 易于贴合政府采购法规场景。
- 离线部署更可控。

缺点：
- 图谱、向量、Wiki Agent、评估和异步任务都要自己实现。
- 容易变成“只学皮毛”，维护成本长期存在。

### 推荐方案：B 为主，A 可选

近期以 B 为主，把核心能力落在本项目数据库和接口里；同时预留 WeKnora-compatible adapter。将来如果公司内网允许部署 WeKnora，可把导入和检索后端切换到 WeKnora sidecar。

## 4. 目标架构

### 4.1 数据层

保留 MySQL 作为主业务数据库，但新增或强化以下表：

- `kb_sources`：原始文件、URL、录入来源、版本、hash、解析状态。
- `kb_documents`：法规本体，区分国家法规、内部制度、地区标准、操作规程。
- `kb_sections`：章节、条、款、项结构，不再把短条文误当最终知识块。
- `kb_chunks`：父子分块，记录 chunk 类型、父级、上下文标题、token、hash。
- `kb_embeddings`：向量索引映射。实际向量建议放 Qdrant 或 pgvector。
- `kb_wiki_pages`：Wiki 页，包括法规总览、主题页、流程页、场景页、条文解释页。
- `kb_wiki_links`：Wiki 页面互链。
- `kb_entities`：实体，如采购人、供应商、财政部门、评审专家、公开招标、质疑、投诉。
- `kb_relations`：实体关系，如“供应商-提出-质疑”“财政部门-处理-投诉”。
- `kb_chunk_entities`：chunk 与实体关联。
- `kb_graph_edges`：chunk-chunk、entity-entity、wiki-wiki、wiki-entity 关系。
- `kb_eval_sets`：回归问题、期望条款、期望答案要点。
- `kb_ingest_tasks`：异步导入任务、阶段状态、错误、重试次数。

### 4.2 索引层

每份法规导入后同步生成四类索引：

1. Sparse index：BM25/关键词，适合精确法规术语。
2. Dense index：embedding 向量，适合语义近似问法。
3. Wiki index：结构化知识页索引，优先服务政策解释、流程、场景问答。
4. Graph index：实体关系和 chunk 图谱，服务多跳推理、职责关系、程序链路。

向量库建议：
- 首选 Qdrant：离线部署简单，WeKnora 也支持 Qdrant。
- 备选 pgvector：如果公司环境更偏 PostgreSQL。
- 暂不建议继续把向量硬塞 MySQL。

图数据库建议：
- 第一阶段用 MySQL 表模拟轻量图。
- 第二阶段接 Neo4j，支持 GraphRAG 和可视化。
- 如果公司内网运维限制较多，可先实现“轻量图谱 + 二跳查询”，不强制 Neo4j。

## 5. 导入构建流水线

### 5.1 文档解析

导入阶段拆成任务流水线：

1. 文件登记：保存 source hash、文件名、版本、法规类型、适用层级。
2. 文本提取：PDF/Word/OCR，保留页码、标题、段落位置。
3. 法规结构解析：识别编、章、节、条、款、项。
4. 清洗和纠错：去页眉页脚、目录、页码、断行、乱码。
5. 原文结构入库：写入 `kb_documents`、`kb_sections`。

验收标准：
- 页面上能看到“原文结构树”，但明确它是源结构，不是最终问答知识。
- 低于一定字数的条款不单独作为可召回 chunk，只作为父级 chunk 的引用证据。

### 5.2 分块

分块策略改为法规专用父子块：

- 父块：章/节/主题上下文，控制在 800-1800 字。
- 子块：条/款/项，控制在 200-600 字。
- 条文过短时并入相邻条或上级父块。
- 每个子块必须带法规名、章节路径、条号、页码或来源位置。

验收标准：
- 小于 80 字且无独立制度含义的 chunk 不进入主召回。
- 问答引用仍可追溯到具体条款。

### 5.3 Wiki 自动生成

把现在的 Wiki Lite 升级为“Policy Wiki Agent”：

- 法规总览页：适用范围、核心制度、章节结构、关键条款。
- 主题页：采购方式、集中采购目录、公开招标限额、质疑投诉、合同验收、专家管理。
- 流程页：按采购对象和金额生成办理路径。
- 场景页：从条文中主动挖掘“阶段 + 异常 + 处理动作”。
- 条文解释页：不是简单复制条文，而是条文要点、适用条件、风险边界、相关条款。

生成方式：
- 第一轮规则挖掘候选。
- 第二轮 LLM 整理 Markdown Wiki。
- 第三轮 LLM/规则校验：必须有来源条款、不能编造不存在制度。
- 第四轮互链：页面之间建立 `[[质疑投诉]]`、`[[中标结果公告]]` 等链接。

验收标准：
- 用户进入知识库默认看到 Wiki 页，而不是条文碎片。
- 每个场景页至少有 2 条来源依据或明确标注“仅为弱场景候选”。
- Wiki 页可一键重建、比对版本、查看来源条款。

### 5.4 图谱构建

图谱分三层：

1. 实体图谱：主体、程序、采购方式、文件、期限、监管动作。
2. Chunk 图谱：哪些条款共同描述同一流程或同一风险。
3. Wiki 图谱：主题页、流程页、场景页之间的互链和引用。

实体类型建议：
- 主体：采购人、代理机构、供应商、财政部门、评审专家、评标委员会。
- 程序：公告、开标、评审、定标、公告、合同、验收、支付。
- 采购方式：公开招标、邀请招标、竞争性谈判、询价、单一来源、框架协议。
- 事项：质疑、投诉、举报、异议、废标、暂停、重新评审、补充论证。
- 约束：期限、金额、目录、审批、备案、禁止行为。

关系类型建议：
- `MAY_SUBMIT`、`MUST_HANDLE`、`APPROVES`、`PUBLISHES`
- `HAS_DEADLINE`、`TRIGGERS`、`PROHIBITS`、`REQUIRES`
- `CITES`、`EXPLAINS`、`BELONGS_TO_STAGE`

GraphRAG 检索：
- 先识别问题实体和阶段。
- 查直接关联实体、二跳关系、关联 chunk。
- 与 BM25、向量、Wiki 结果融合。

验收标准：
- “评标专家身体不适”“中标公示期举报”“质疑答复超期”这类问题能通过图谱找到相关主体、阶段和处理动作。
- 能在管理页看到图谱预览和当前问题命中的路径。

## 6. 问答链路重构

### 6.1 查询分类

先做问题路由：

- 流程决策：用户问“怎么弄、走什么流程、采购方式”。
- 政策查询：用户问“怎么规定、依据是什么”。
- 特殊情形：用户问“如果发生 X 怎么处理”。
- 材料清单：用户问“需要哪些材料”。
- 风险合规：用户问“能不能、是否违规、风险是什么”。
- 非采购问题：引导回采购事项。

### 6.2 检索编排

不同问题走不同检索策略：

- 流程决策：槽位抽取 + Wiki 流程页 + 图谱阶段路径 + 条款依据。
- 政策查询：BM25 + Dense + 条文解释页。
- 特殊情形：场景 Wiki + GraphRAG + 相关条款。
- 材料清单：流程页 + 文件/材料实体 + 单位内控制度。
- 风险合规：负面义务条款 + 禁止行为实体 + 案例/问答回归库。

融合排序建议：

```
final_score =
  bm25_score * 0.25 +
  dense_score * 0.25 +
  wiki_score * 0.25 +
  graph_score * 0.20 +
  freshness_or_level_score * 0.05
```

### 6.3 回答生成

回答不应完全依赖大模型自由发挥，改为模板 + LLM 润色：

- 事实已足够：直接给办理判断、依据、步骤、风险。
- 事实缺关键条件：主动问 1-2 个最关键问题，而不是列一堆缺项。
- 法规库缺地方标准：明确说明“当前知识库缺少本地金额标准”，给下一步核对路径。
- 多制度冲突：提示冲突并列出上位法优先、特别法优先、新法优先等判断规则。

### 6.4 多轮状态

多轮状态只保存在浏览器会话/后端内存，不跨刷新持久化。状态内容：

- 用户原始意图。
- 已确认槽位：地区、单位层级、对象类型、金额、目录状态、特殊情形。
- 待确认关键事实。
- 已命中的 Wiki 页、图谱路径、条款依据。

验收标准：
- 用户补充“北京、政府单位、不在集中采购目录”后，系统必须沿用上轮电脑采购问题，不重新分类成政策查询。

## 7. 管理端改造

知识库管理页改成四个视图：

1. 源文档：原文件、版本、解析状态。
2. 原文结构：章/节/条/款/项，用于追溯。
3. 智能知识页：Wiki 场景、主题、流程、条文解释。
4. 图谱与评估：实体图谱、关系、召回测试、失败样本。

必须支持：

- 一键重建某份法规的 chunk / wiki / graph / vector。
- 查看每个 Wiki 页引用了哪些条款。
- 标记低质量场景页并排除检索。
- 对问答失败样本生成回归测试。

## 8. 离线部署要求

公司内网部署时建议组件：

- Node 后端：现有业务服务。
- MySQL：业务和元数据。
- Qdrant：向量数据库。
- Neo4j：可选图数据库。
- MinIO：可选文件对象存储。
- 公司内部 Ollama/OpenAI-compatible API：LLM 和 embedding。
- Redis/队列：异步导入任务，可先用数据库任务表替代。

不能依赖公网服务。所有模型、embedding、OCR、向量库、图数据库都应支持内网部署。

## 9. 实施阶段

### P0：稳定当前分支

- 清理工作区脏文件。
- 确认 `npm run build`、后端 smoke tests 全部稳定。
- 管理页默认展示智能知识页。
- 明确源条款和智能知识页的边界。

### P1：真正向量化

- 接入 embedding 配置。
- 增加 Qdrant 或 pgvector。
- 为 chunk、wiki page、entity summary 建 embedding。
- 检索融合 BM25 + dense。

验收问题：
- 同义问法能命中相同条款。
- 不含精确关键词的问题召回质量明显提升。

### P2：Wiki Agent

- 用 LLM 从法规结构生成 Wiki 页。
- 生成互链。
- 增加 Wiki 质量校验。
- 管理端支持 Wiki 页重建和禁用。

验收问题：
- 用户问流程、政策、场景时，Top evidence 优先出现 Wiki 页。
- Wiki 页不是条文复制，而是制度化解释。

### P3：轻量图谱

- 抽取实体和关系。
- 构建 MySQL 版图谱。
- 实现一跳/二跳 GraphRAG。
- 问答日志显示图谱命中路径。

验收问题：
- 涉及主体、期限、程序跳转的问题能自动串起多条法规。

### P4：Neo4j GraphRAG

- 接入 Neo4j。
- 把实体、关系、chunk、wiki page 写入图数据库。
- 增加图谱可视化。
- 支持社区摘要或主题子图摘要。

验收问题：
- 多跳问题比普通 RAG 更稳定。
- 图谱路径能解释回答依据。

### P5：Agentic QA

- 区分 Quick Q&A 和 Agent Mode。
- Agent 可调用：检索、图谱查询、目录/限额查询、问答历史、回归测试。
- 管理端显示工具调用过程。

验收问题：
- 复杂采购流程问题不再一次性胡答，而是主动查、补问、综合判断。

## 10. 质量评估

建立固定测试集：

- 采购方式判断：电脑、绿化、营房修缮、软件系统、物业服务。
- 政策查询：应急采购、单一来源、进口产品、框架协议。
- 特殊情形：专家身体不适、中标公示期举报、供应商不足三家、质疑超期、合同变更。
- 非采购问题：引导能力。
- 多轮补充：缺地区、缺目录、缺金额、缺对象性质。

指标：

- Top-5 召回是否包含正确法规。
- Top-5 是否包含正确 Wiki/场景页。
- 答案是否引用正确条款。
- 是否错误追问已给出的信息。
- 首 token 时间和总响应时间。
- 回答是否可执行、像客服、非模板腔。

## 11. 风险与取舍

- 不能一次性把 WeKnora 全部搬进来，否则复杂度会失控。
- 图谱不是越多越好，低质量实体关系会污染检索。
- Wiki 页必须有来源条款校验，否则会变成“模型编制度”。
- 向量检索必须和 BM25、Wiki、GraphRAG 融合，不能替代所有检索。
- 管理端必须让用户看懂“源文档、原文结构、智能知识页、图谱”四层区别。

## 12. 下一步建议

下一轮建议直接做 P1 + P2 的基础版：

1. 选定向量库：Qdrant 优先。
2. 接入公司内部 API 或本地 Ollama 的 embedding 模型。
3. 为 `knowledge_chunks` 和 `policy_wiki_pages` 建 embedding。
4. 改造 `hybridPolicyRetriever`，真正使用 dense retrieval。
5. 增加 Wiki Agent 生成器，用 LLM 生成法规总览、主题页、场景页。
6. 建 30 条回归测试问题，作为后续优化底线。

## 参考资料

- WeKnora GitHub README：https://github.com/Tencent/WeKnora
- WeKnora DeepWiki Overview：https://deepwiki.com/Tencent/WeKnora
- 腾讯云开发者社区《GraphRAG 知识图谱在 WeKnora 中的实现》：https://cloud.tencent.com/developer/article/2651745

## 13. 推进记录

### 2026-05-09：P1 向量化基础版

已完成：

- 新增 `kb_embeddings` 向量缓存表，用于记录 Wiki 页和知识块的 embedding 元数据、模型、维度、内容 hash 和向量。
- 新增 `embeddingRepository`，统一处理 embedding 源收集、增量重建、dense 检索和结果回填。
- 新增 `build_knowledge_embeddings.mjs`，可对 `policy_wiki_pages` 与 `knowledge_chunks` 批量建立向量索引。
- 改造 `hybridPolicyRetriever`，把 dense 结果与 BM25、Wiki、知识块结果一起做 RRF 融合。
- 管理端后端接口增加向量索引状态与重建入口：`/api/knowledge/admin/index-status`、`/api/knowledge/admin/rebuild-embeddings`。
- `rebuild_pdf_knowledge_chunks.mjs` 和 `migrate_weknora_inspired_chunks.mjs` 增加 `--build-embeddings` 参数。
- 新增 30 条采购问答回归样本，覆盖采购方式、政策查询、特殊情形、材料清单、风险合规、非采购问题和多轮补充。

本轮取舍：

- 计划里推荐 Qdrant 作为正式向量库；本轮先用 MySQL 向量缓存作为过渡实现，保证离线环境和当前项目能立即跑通闭环。
- 已预留 provider 边界，后续可把 `kb_embeddings` 的向量存储替换/同步到 Qdrant。
- 本机没有安装 `nomic-embed-text`，真实 API embedding 返回 `model not found`。因此新增了显式的 `KB_EMBEDDING_PROVIDER=hash` 开发兜底模式，只用于无 embedding 模型时验证索引流水线，不作为最终语义检索方案。

验证结果：

- `KB_EMBEDDING_PROVIDER=hash node backend/scripts/build_knowledge_embeddings.mjs --force` 已为 1001 条 Wiki/Chunk 源建立本地哈希向量。
- dense 检索可命中“中标/成交结果公告期异议质疑处理”等场景 Wiki 页。
- `node --check` 已覆盖新增和改动的后端模块。
- 已通过：`test_regression_eval_set`、`test_question_router`、`test_policy_retrieval_planner`、`test_rule_engine`、`test_adaptive_chunker`、`test_slot_extractor`、`test_policy_tagger`、`test_pdf_chunk_rebuild_audit`。
- `frontend npm run build` 通过，仍有 Vite 大 chunk 警告。

下一步：

- 接入正式 Qdrant provider，并让 MySQL 只保存向量元数据和 Qdrant point id。
- 在管理员页面补“向量索引重建/状态/失败明细”按钮和结果展示。
- 开始 P2：用 LLM 生成 Wiki Agent 页面，并增加来源校验和禁用低质页面能力。

### 2026-05-09：P3 轻量图谱基础版

已完成：

- 新增 `policyGraphRepository`，用 MySQL 构建离线可部署的 Graph Lite。
- 新增图谱表：`kb_entities`、`kb_relations`、`kb_chunk_entities`、`kb_graph_edges`。
- 内置政府采购领域实体词典，覆盖主体、采购方式、程序阶段、事项、动作和约束。
- 从 `policy_wiki_pages` 与 `knowledge_chunks` 主动抽取实体，生成 source-entity 边和一跳实体关系。
- 新增 `build_policy_graph.mjs`，可单独重建轻量政策图谱。
- `rebuild_pdf_knowledge_chunks.mjs` 与 `migrate_weknora_inspired_chunks.mjs` 增加 `--build-graph`。
- `hybridPolicyRetriever` 已融合 GraphRAG Lite 结果：`BM25 + Wiki + Chunk + Dense + Graph`。
- 管理端后端接口增加图谱状态与重建入口：`/api/knowledge/admin/index-status`、`/api/knowledge/admin/rebuild-graph`。

本轮取舍：

- 计划里推荐 Neo4j 作为正式图数据库；本轮先用 MySQL 图谱表跑通实体、关系、GraphRAG 融合闭环，保证离线部署简单。
- 图谱抽取目前以领域词典和规则关系为主，不依赖 LLM；优点是稳定可控，缺点是关系表达还比较粗。
- 后续接公司内部 LLM 后，应增加“LLM 抽取候选 + 规则校验 + 来源条款绑定”的图谱构建阶段。

验证结果：

- `node backend/scripts/build_policy_graph.mjs` 已从 1001 条 Wiki/Chunk 源生成 23 类实体、908 个有实体链接的来源、4816 个实体提及和 823 条关系。
- 图谱检索可召回“评审/评标过程中专家身体不适或无法继续履职”“中标/成交结果公告期异议质疑处理”等场景页。
- 新增 `test_policy_graph_retrieval` 用于固定专家身体不适、中标公示期举报两类图谱召回样本。

下一步：

- 给管理端增加“图谱与评估”视图，展示命中实体、关系路径和低质关系排除。
- 把图谱命中路径写入问答日志，便于解释回答为什么引用这些依据。
- 接入 Neo4j adapter，把 MySQL Graph Lite 同步为正式 GraphRAG 图数据库。
