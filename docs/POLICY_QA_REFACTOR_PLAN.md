# 政策问答严肃化改造计划

## 目标

将当前“条款级 BM25 + LLM 生成”的 RAG 问答，改造成更适合政府采购政策指导场景的混合架构：

```text
用户问题
→ 槽位抽取
→ 结构化规则引擎初判
→ PageIndex-like 政策树导航
→ BM25 条款精检
→ LLM 基于规则结论和证据表达
→ 历史、检索轨迹、质量评估
```

核心原则：

- 规则引擎负责可确定的政策结论。
- RAG 负责找到法规依据和上下文解释。
- LLM 负责语言组织、缺失条件追问、摘要表达。
- 任何严肃结论必须能追溯到规则或条款。
- 条件不足时必须明确“不足以最终判断”。

## 当前现状

### 主链路

当前前端主要调用流式接口：

- `frontend/src/views/PolicyQA.vue` 的 `sendQuestion()`
- `frontend/src/api/index.js` 的 `api.askStream()`
- `POST /api/knowledge/qa/ask-stream`
- `backend/src/routes/knowledge.js`
- `backend/src/services/lawQAAgent.js` 的 `answerQAStream()`

`answerQAStream()` 现在的核心流程：

```text
getBM25()
→ analyzeQuestionWithLLM()
→ bm25.search()
→ verifyRelevanceWithLLM() 可选
→ rerankWithVector() 可选
→ formatClauseContext()
→ buildPrompt()
→ callOllamaStream()
→ saveQAHistory()
→ generateRelatedQuestions()
```

### 已有优势

- 已经按法规条款粒度建立 BM25 索引。
- 法规导入时会把完整法规和拆分条款写入 `regulations`。
- SSE 流式问答体验已经可用。
- 前端可以展示引用来源。
- BM25 索引支持手动刷新和导入后防抖刷新。

### 主要不足

- 没有真正的结构化槽位抽取。
- 采购方式、限额、流程等结论仍依赖 LLM 和检索上下文。
- BM25 全库检索容易被词面相似误导。
- BM25 分数被当成绝对置信度使用，不严谨。
- 法规结构索引不完整，章节、条、款、项没有统一导航层。
- 历史表未保存槽位、规则结论、检索轨迹，难以复盘质量问题。
- `lawQAAgent.js` 职责过重，后续继续堆逻辑会难维护。

## 目标架构

### 1. 槽位抽取层

新增 `backend/src/services/questionSlotExtractor.js`。

输入用户问题，输出结构化槽位：

```json
{
  "intent": "choose_procurement_method",
  "item": "电脑",
  "procurementCategory": "goods",
  "amount": 1500000,
  "amountText": "150万元",
  "methodMentioned": null,
  "stage": null,
  "flags": {
    "computer": true,
    "officeEquipment": true,
    "urgent": false,
    "singleSource": false,
    "imported": false,
    "confidential": false
  },
  "missingFields": ["region", "catalogStatus"]
}
```

第一阶段使用正则、词典和简单规则，不依赖 LLM。后续可增加 LLM JSON schema 抽取作为补充，但必须可校验、可降级。

### 2. 结构化规则引擎

新增 `backend/src/services/qaRuleEngine.js`。

输入 `question + slots`，输出规则初判：

```json
{
  "applicable": true,
  "confidence": "partial",
  "conclusion": "150万元电脑采购通常属于货物采购，应先确认是否在集中采购目录内以及当地公开招标数额标准。",
  "decisionType": "procurement_method",
  "recommendedMethod": null,
  "conditions": [
    "如果在集中采购目录内，应按集中采购/框架协议/协议供货等目录规则执行",
    "如果达到公开招标数额标准，原则上应公开招标"
  ],
  "missingFields": ["region", "catalogStatus"],
  "searchAnchors": [
    "采购方式",
    "公开招标数额标准",
    "集中采购目录",
    "货物采购",
    "框架协议",
    "协议供货"
  ],
  "riskWarnings": [
    "不得通过拆分项目规避公开招标",
    "不得忽略集中采购目录和内部制度要求"
  ]
}
```

第一阶段先硬编码有限规则，覆盖最常见问题：

- 金额 + 货物/电脑 → 采购方式判断。
- 公开招标、竞争性谈判、询价、单一来源适用条件。
- 采购流程类问题。
- 材料/文件类问题。

第二阶段把规则迁移到数据库表。

### 3. PageIndex-like 政策树导航

新增 `backend/src/services/pageIndexNavigator.js`。

目标不是照搬 PageIndex，而是在本项目中建立“政策目录树索引”：

```text
法规
→ 章
→ 节
→ 条
→ 款/项
```

第一阶段不强依赖新表，先从 `regulations` 已有字段派生：

- `parent_regulation_id`
- `title`
- `chapter`
- `clause_number`
- `content`
- `regulation_type`
- `internal_level`

根据 `slots + ruleResult.searchAnchors` 产生导航候选：

```json
{
  "candidateDocIds": ["..."],
  "candidateParentIds": ["..."],
  "anchors": ["公开招标数额标准", "集中采购目录"],
  "trace": [
    {
      "step": "anchor_match",
      "anchor": "公开招标数额标准",
      "matched": 8
    }
  ]
}
```

后续阶段新增 `policy_index_nodes` 表，持久化树结构。

### 4. BM25 精检增强

修改 `backend/src/services/bm25Retriever.js`。

给 `search(query, topN, options)` 增加候选过滤：

```js
bm25.search(query, 20, {
  candidateDocIds,
  candidateParentIds
})
```

目标：先由规则/导航缩小范围，再在候选范围内做 BM25 精检；如果候选范围为空，再全库 fallback。

### 5. LLM 回答改造

修改 `buildPrompt()` 和主链路，让 LLM 收到：

- 用户问题
- 槽位抽取结果
- 规则引擎结论
- 缺失条件
- 检索到的条款原文
- 检索轨迹摘要

输出结构固定：

```text
【直接结论】
【判断前提】
【法律依据】
【还需确认】
【风险提示】
【下一步建议】
```

要求：

- 不得编造条款。
- 无依据的结论必须标为“需进一步确认”。
- 规则结论优先于模型自由发挥。

### 6. 历史和评估

第一阶段新增可选字段或新表保存检索轨迹。推荐新建 `qa_trace_logs`，避免破坏现有 `qa_history`：

```sql
CREATE TABLE qa_trace_logs (
  id VARCHAR(36) PRIMARY KEY,
  qa_history_id VARCHAR(36),
  question TEXT NOT NULL,
  slots_json JSON,
  rule_result_json JSON,
  navigation_trace_json JSON,
  retrieval_trace_json JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

后续用它做质量评估：

- 槽位是否抽对。
- 规则结论是否合理。
- 检索是否命中关键条款。
- LLM 是否忠实表达。

## 实施阶段

### Phase 0：计划和基线

目标：不改主逻辑，明确范围和验收。

任务：

- 编写本计划。
- 收集 20 个采购政策测试问题。
- 为每个问题标注：意图、关键槽位、期望引用、不可接受答案。

验收：

- 有文档。
- 有测试样例。
- 当前构建和模块加载通过。

### Phase 1：最小可用严肃化链路

目标：不破坏现有 SSE，加入槽位、规则和导航。

任务：

1. 新增 `questionSlotExtractor.js`。
2. 新增 `qaRuleEngine.js`。
3. 新增 `pageIndexNavigator.js`。
4. 修改 `bm25Retriever.search()` 支持候选过滤。
5. 修改 `lawQAAgent.js`：
   - `answerQAStream()` 插入槽位抽取、规则引擎、导航。
   - `answerQA()` 同步逻辑。
   - `buildPrompt()` 加入规则结论。
   - SSE 增加可选 `analysis` 事件，保持旧事件兼容。
6. 新增基础单元/加载测试脚本。

验收：

- 现有前端无需修改即可继续问答。
- 问“150万元电脑采购怎么弄”时，答案明确提示需要确认集中采购目录和当地标准。
- 不再只给单一绝对结论。
- 引用条款仍能展示。
- `npm run build` 通过。
- 后端模块加载通过。

### Phase 2：持久化政策树索引

目标：把 PageIndex-like 导航从派生逻辑升级为数据库索引。

任务：

1. 新增迁移脚本创建 `policy_index_nodes`。
2. 导入法规时同步生成索引节点。
3. 对历史数据提供 rebuild 脚本。
4. 管理后台增加索引状态检查。

建议表结构：

```sql
CREATE TABLE policy_index_nodes (
  id VARCHAR(36) PRIMARY KEY,
  regulation_id VARCHAR(36) NOT NULL,
  parent_node_id VARCHAR(36),
  node_type VARCHAR(50) NOT NULL,
  title VARCHAR(500) NOT NULL,
  path_text VARCHAR(1000),
  summary TEXT,
  keywords JSON,
  clause_id VARCHAR(36),
  clause_number VARCHAR(50),
  chapter VARCHAR(200),
  sort_order INT DEFAULT 0,
  regulation_type VARCHAR(50),
  internal_level INT,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_regulation (regulation_id),
  INDEX idx_parent (parent_node_id),
  INDEX idx_type (node_type),
  INDEX idx_clause (clause_id),
  FULLTEXT INDEX ft_policy_index (title, path_text, summary)
);
```

验收：

- 新导入法规能生成树节点。
- 旧法规能通过脚本重建。
- 查询链路能返回导航 trace。

### Phase 3：结构化规则库

目标：把关键采购判断从代码硬编码迁移到数据库。

建议表：

- `procurement_threshold_rules`
- `procurement_catalog_rules`
- `procurement_method_rules`
- `procurement_process_rules`
- `rule_evidence_links`

验收：

- 管理员可维护规则。
- 问答结论可追溯到规则 ID 和法规条款。
- 规则变更后无需改代码。

### Phase 4：质量评估和回归

目标：让问答质量可测试。

任务：

- 新增 `backend/tests/qa-evaluation-cases.json`。
- 新增评估脚本：运行问题，检查槽位、规则、引用和答案关键点。
- 输出通过率报告。

验收：

- 至少 50 个测试问题。
- 每次改动可跑回归。
- 关键问题失败时能定位是槽位、规则、检索还是生成问题。

## 第一阶段详细任务分解

### Task 1.1 槽位抽取

文件：`backend/src/services/questionSlotExtractor.js`

能力：

- 金额识别：`150万`、`150万元`、`1.5百万`、`500000元`。
- 品类识别：电脑、服务器、打印机、办公设备 → `goods`。
- 意图识别：
  - `choose_procurement_method`
  - `explain_process`
  - `required_documents`
  - `legal_basis`
  - `risk_check`
- 缺失字段判断。

### Task 1.2 规则引擎

文件：`backend/src/services/qaRuleEngine.js`

第一版规则：

- 货物采购 + 金额存在 → 需要判断目录和公开招标标准。
- 电脑/办公设备 → 高概率涉及集中采购目录或框架协议。
- 金额达到或接近常见公开招标阈值时 → 提醒确认当地/单位阈值。
- 缺地区、目录状态时 → 不给最终唯一采购方式。

### Task 1.3 PageIndex-like 导航

文件：`backend/src/services/pageIndexNavigator.js`

第一版逻辑：

- 从 `regulations` 条款记录中读取标题、章节、条号、父法规。
- 按 `searchAnchors` 做标题和内容关键词匹配。
- 返回候选 `docIds`、`parentIds` 和 trace。

### Task 1.4 BM25 候选过滤

文件：`backend/src/services/bm25Retriever.js`

修改：

- `search(query, topN = 10, options = {})`
- 支持 `candidateDocIds` 和 `candidateParentIds`。
- 如果过滤后无结果，调用方决定是否 fallback，不在检索器里隐藏行为。

### Task 1.5 集成到问答链路

文件：`backend/src/services/lawQAAgent.js`

新增流程：

```text
slots = extractQuestionSlots(question)
ruleResult = evaluatePolicyRules(question, slots)
navigation = navigatePolicyIndex(question, slots, ruleResult)
searchQuery = buildSearchQuery(question, slots, ruleResult)
bm25Results = bm25.search(searchQuery, 20, navigation.candidates)
if empty: bm25.search(searchQuery, 20)
topResults = rerank...
prompt = buildPrompt(question, context, slots, ruleResult, navigation)
```

### Task 1.6 验收样例

至少覆盖：

1. 我想采购一批电脑，预算150万元左右，应该怎么弄？
2. 50万电脑采购应该用什么方式？
3. 公开招标需要哪些流程？
4. 单一来源采购需要什么条件？
5. 询价采购适用于什么情况？
6. 招标文件需要包含哪些内容？
7. 采购文件要保存多久？
8. 内部制度和国家法规冲突时按哪个执行？

## 风险和控制

- 不一次性替换所有链路，先保持旧 SSE 输出兼容。
- 规则引擎第一版只做“辅助结论”和“缺项提醒”，避免误判。
- 新增服务文件先独立测试，再集成。
- 不删除旧 `/api/qa/ask`，但文档标记为 legacy。
- 所有新增事件前端可以忽略，避免 UI 破坏。
- 对政策结论使用保守措辞。

## 后续协作方式

- 主控负责计划、架构、验收和最终集成。
- 子智能体可并行承担：
  - 槽位抽取实现。
  - 规则引擎实现。
  - PageIndex 导航实现。
  - 测试样例和评估脚本。
- 每个子任务必须声明文件所有权，避免并发改同一文件。
