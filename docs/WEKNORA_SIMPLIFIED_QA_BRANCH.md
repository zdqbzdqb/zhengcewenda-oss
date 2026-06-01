# WeKnora 简化问答实验分支说明

分支：`feature/weknora-simplified-qa`

## 目标

本分支用于测试一种更贴近 WeKnora 的问答体验：减少系统在回答前的自制判断、二级引导和预制规则回答，让详细的内部法规知识库与本地 LLM 直接发挥作用。

适用场景：

- 单位内部法规、流程表、限额表、处理口径已经非常细；
- 用户经常直接引用内部制度中的短语或标题；
- 过多的“缺字段判断”“引导式补充条件”会阻碍检索和生成；
- 希望优先观察 RAG 检索证据与 LLM 生成效果。

## 本分支默认行为

1. 前端智能问答页不再展示起始引导卡和二级结构化选项。
2. 输入框只发送用户原始问题，不再把引导选项拼接成问题。
3. 后端仍保留意图识别、标签、规则和 PageIndex，但主要作为检索提示使用。
4. 后端默认不因 `clarificationNeeded` 进入“等待补充信息”状态。
5. 命中证据后优先交给 LLM 生成答案，不再优先使用采购方式、特情、政策查询等自制确定性回答。
6. 只有在 LLM 调用失败或输出明显不完整时，才使用原确定性回答作为兜底。
7. 保留轻量多轮上下文：同一页面会话内，短补充信息会自动合并上一问；刷新页面、关闭窗口后重新打开，前端会生成新的会话。

## 知识库清空

管理员登录后，可在知识库页面的“批量管理”中一键清空知识库。清空范围包括：

- `regulations`
- `knowledge_base`
- `knowledge_chunks`
- `policy_wiki_pages`
- `policy_wiki_page_sources`
- `policy_wiki_relations`
- `kb_embeddings`
- `kb_entities`
- `kb_relations`
- `kb_chunk_entities`
- `kb_graph_edges`
- `regulation_changelog`

该操作不会删除采购流程链路、节点、用户、系统设置等业务配置。清空后会刷新 BM25 内存索引，避免继续命中旧法规。

接口仍保留 `ADMIN_CLEAR_PASSWORD` 密码方式，便于离线环境脚本或旧页面兜底调用；管理员登录态下无需重复输入清空密码。

## DOCX 导入后的索引维护

本分支继续强化“正规 DOCX 法规汇编导入后即可用于问答”的路径：

1. 导入 DOCX 后会写入源法规、条款、知识库条目、检索块和 Wiki 知识页。
2. 导入成功后会自动异步维护检索索引：刷新 BM25、补建向量索引、重建轻量图谱。
3. 自动维护失败不会回滚导入，避免因为目标机缺少 embedding 模型导致法规无法入库；失败信息会写入后端日志。
4. 知识库页面新增“维护检索索引”按钮，可手动统一维护 BM25、向量索引和图谱。

可通过环境变量控制自动维护：

```bash
KB_AUTO_REBUILD_EMBEDDINGS=true
KB_AUTO_REBUILD_GRAPH=true
KB_AUTO_REBUILD_DELAY_MS=1500
```

如果目标机暂时没有可用 embedding 模型，可先设置：

```bash
KB_AUTO_REBUILD_EMBEDDINGS=false
```

此时 BM25、知识块、Wiki 和图谱仍可参与问答，后续模型就绪后再在知识库页面手动维护索引。

## 导入验收脚本

导入单位内部法规后，可运行：

```bash
cd backend
node scripts/audit_knowledge_build.mjs
```

脚本会输出：

- 源法规数量
- 条款数量
- `knowledge_base` 条目数量
- `knowledge_chunks` 检索块数量
- Wiki 知识页数量
- 向量 ready 数量
- 图谱实体、关系、链接数量
- 典型问题的混合检索召回来源和前 5 条证据

也可以指定自己的验收问题：

```bash
node scripts/audit_knowledge_build.mjs --query "价格虚高问题处理应该怎么办" --query "限额标准怎么规定"
```

同一套验收能力也已接入管理后台：进入管理员页面的知识库管理，在“知识库构建状态”区域点击“开始验收”，即可查看源法规、条款、检索块、Wiki、向量、图谱计数，以及典型问题的召回证据。命令行脚本和页面接口共用 `knowledgeBuildAuditService`，结果口径一致。

## 开关

本分支默认开启简化模式：

```bash
QA_SIMPLIFIED_WEKNORA_MODE=true
```

如需临时回到旧的强规则/强引导逻辑，可设置：

```bash
QA_SIMPLIFIED_WEKNORA_MODE=false
```

## 保留能力

本分支没有删除原有代码，只是默认绕开用户可见的引导和预制回答优先级。因此仍保留：

- 多路检索：BM25、knowledge_chunks、dense、wiki、graph；
- off-topic 前知识库探测；
- LLM 生成失败时的规则化兜底；
- 旧版引导 UI 代码，便于后续对比或恢复。

## 验证重点

建议重点测试内部法规中的具体标题、短语、表格字段和金额限制，例如：

- “价格虚高问题处理应该怎么办”
- “达到多少金额需要公开招标”
- “评审专家无法继续评审如何处理”
- “中标公示期收到举报怎么处理”

观察指标：

- 是否先检索到内部法规中的具体条款或表格；
- 回答是否少出现无效反问；
- 是否减少“当前问题暂未识别为采购相关事项”的误判；
- LLM 是否能更自然地综合内部制度内容。
