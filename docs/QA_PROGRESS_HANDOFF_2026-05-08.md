# 智能问答改造进度交接 2026-05-08

## 当前目标

把政策问答从“LLM 关键词 + BM25 + LLM 回答”升级为：

```text
问题槽位抽取
-> 规则初判
-> 标签化检索计划
-> 标签候选 + PageIndex 候选
-> BM25 精检
-> LLM 受约束表达
```

目标是减少本地模型自由发挥，让采购政策问答更稳定、更可解释。

## 已完成

### 1. 规则与标签链路

已新增：

- `backend/src/services/questionSlotExtractor.js`
- `backend/src/services/qaRuleEngine.js`
- `backend/src/config/policyTaxonomy.js`
- `backend/src/services/policyTagger.js`
- `backend/src/services/policyIntentAnalyzer.js`
- `backend/src/services/policyRetrievalPlanner.js`
- `backend/src/services/policyTagRepository.js`
- `backend/scripts/rebuild_policy_tags.mjs`

已接入：

- `backend/src/services/lawQAAgent.js`
- `backend/src/services/pageIndexNavigator.js`
- `backend/src/routes/import.js`
- `backend/scripts/migrate_clauses.mjs`

### 2. 已修复的问题

#### MySQL prepared statement 错误

之前日志：

```text
Tag candidate lookup failed: Incorrect arguments to mysqld_stmt_execute
[PageIndex] navigation failed: Incorrect arguments to mysqld_stmt_execute
```

原因：

当前 MySQL/mysql2 组合对 `LIMIT ?` 的 prepared statement 有问题。

处理：

- `policyTagRepository.js` 中的 `LIMIT ?` 改为经过数值夹取后的字面量。
- `pageIndexNavigator.js` 中的 `LIMIT ?` 同样改为数值字面量。

验证：

用 `node -r dotenv/config` 连接真实 DB 后，标签候选和 PageIndex 查询都能正常返回。

#### LLM 关键词生成阻塞

之前日志：

```text
[Agent] LLM 生成关键词 (252.285s)
```

处理：

默认关闭热路径上的 LLM 关键词扩展。现在默认使用规则/标签检索计划。

只有设置：

```env
ENABLE_LLM_QUERY_EXPANSION=true
```

才会启用 `analyzeQuestionWithLLM()`。

#### 流式 abort 过早

之前可能出现：

```text
Ollama 流式调用失败: This operation was aborted
```

处理：

`knowledge.js` 中 abort 从 `req.close` 改为 `res.close`，并且只有响应未正常结束时才 abort。

## 当前最新日志状态

用户问题：

```text
我想采购一批电脑，预算150万元左右，应该怎么弄？
```

后端现在能很快输出：

```text
Slot extraction:
intent=choose_procurement_method
amount=1500000
category=goods
flags.computer=true
missingFields=["region","catalogStatus"]

Retrieval plan:
mustTags=["government_procurement","procurement_method","goods","computer"]
shouldTags=[
  "centralized_procurement_catalog",
  "open_tender_threshold",
  "office_equipment",
  "framework_agreement",
  "agreement_supply",
  "electronic_marketplace",
  "open_tender",
  "distributed_procurement_limit"
]

PageIndex navigation:
candidateDocIds=90
candidateParentIds=6
tagCandidates=80
```

说明：

- 标签表已经可用。
- 标签候选已经生效。
- PageIndex 不再报 SQL 错误。
- LLM 关键词扩展已经不再阻塞。

## 当前仍然可疑的问题

### 1. 从 BM25 到页面回答之间仍然等待很久

最新日志在这里停住很久：

```text
[Agent] BM25 top1 score=193.8 ≥ 50，跳过 LLM 验证
```

之后页面才出现回答。

这说明当前主要耗时已经转移到：

```text
buildPrompt()
-> callOllamaStream()
-> 本地 Ollama 生成最终答案
```

明早优先排查：

1. 给 `callOllamaStream()` 增加计时日志：
   - fetch 开始
   - Ollama 首 token 时间
   - 总 token 数
   - 完成时间
2. 检查 prompt 长度：
   - `contextText.length`
   - `ruleContext.length`
   - topResults 条数和每条正文长度
3. 适当压缩 prompt：
   - topResults 从 5 降到 3
   - 每条条文截断到 600-1000 字
   - trace 只保留摘要，不把完整 JSON 塞给模型
4. 降低 Ollama 输出预算：
   - 当前 `num_predict=4096`
   - 可先改为 `1200` 或 `1600`
5. 设置首 token 超时或总超时，避免前端长时间无反馈。

### 2. BM25 top1 仍可能不够理想

当前 top1：

```text
《非招标采购方式管理办法》第三条
```

它确实和“未达到公开招标数额标准时可采用非招标采购方式”有关，但对“150万元电脑采购”而言，理想证据应该优先覆盖：

- 集中采购目录
- 公开招标数额标准
- 货物采购
- 电脑/办公设备/框架协议/协议供货/电子卖场
- 达到公开招标数额标准后的审批要求

明早可优化：

1. BM25 结果重排时加入标签分：
   - 命中 `open_tender_threshold` 加分
   - 命中 `centralized_procurement_catalog` 加分
   - 命中 `subject-computer` 或 `subject-office-equipment` 加分
2. 避免只按 BM25 分数判断“置信度高”。
   当前：

   ```text
   BM25 top1 score >= 50 跳过 LLM 验证
   ```

   这个逻辑不严谨。BM25 高分只代表词面相关，不代表证据覆盖完整。
3. 增加 evidence coverage 检查：

   ```text
   是否覆盖目录？
   是否覆盖公开招标数额标准？
   是否覆盖非招标方式审批？
   是否覆盖实施计划/备案？
   ```

### 3. 页面回答结构仍是旧栏目

页面回答是：

```text
【直接回答】
【法律依据】
【补充说明】
```

但我们期望逐步改为：

```text
【初步判断】
【还需确认】
【适用依据】
【办理建议】
【风险提示】
```

可能原因：

- prompt 中旧中文要求仍然存在，和新增英文/中文结构要求冲突。
- 模型沿用旧格式。

明早建议：

1. 重写 `buildPrompt()`，不要在旧 prompt 上继续叠加。
2. 只保留一个清晰中文 prompt。
3. 把规则结论和条款证据拆成清晰块，不要混杂长 JSON。

### 4. 检索日志重复

当前 BM25 查询日志出现两次类似内容：

```text
[BM25] 查询 ...
[BM25] top1 ...
[BM25] 查询 ...
[BM25] top1 ...
```

原因可能是：

- `bm25Retriever.search()` 内部本身打印一次。
- `lawQAAgent.js` 外层又打印了一次。

这个不是功能错误，但影响排查。明早可精简日志。

## 明早建议优先级

### P0：定位最终回答慢的问题

文件：

- `backend/src/services/lawQAAgent.js`

具体做：

- 给 `callOllamaStream()` 加首 token 计时。
- 给 `buildPrompt()` 输出 prompt 长度日志。
- 限制条文上下文长度。
- 降低 `num_predict`。

### P1：重写回答 prompt

目标：

- 不再输出旧三段式。
- 明确要求缺失条件时不能下最终结论。
- 强制输出固定栏目。

### P2：加入标签重排

目标：

- BM25 topN 后，按标签覆盖和规则需求重排。
- 优先让“目录、阈值、方式审批、电脑/办公设备”证据进入 topResults。

### P3：清理日志

目标：

- 去掉重复 BM25 日志。
- 输出更有用的 trace：

```text
retrievalPlan tags
tagCandidates count
pageIndex candidates count
bm25 top5 titles
prompt chars
first token ms
total answer ms
```

## 已运行过的验证

```powershell
cd D:\workplace\zhengcewenda\backend
node test_policy_tagger.mjs
node test_policy_retrieval_planner.mjs
node test_policy_tag_repository_load.mjs
node test_slot_extractor.mjs
node test_rule_engine.mjs
```

前端构建：

```powershell
cd D:\workplace\zhengcewenda\frontend
npm.cmd run build
```

真实 DB 验证需要加载 `.env`：

```powershell
cd D:\workplace\zhengcewenda\backend
node -r dotenv/config ...
```

MySQL 密码：

```text
1qaz2wsx
```

## 当前结论

今晚已经把“检索前半段”修到基本正常：

- 槽位识别正常。
- 检索计划正常。
- 标签候选正常。
- PageIndex 正常。
- BM25 能返回条款。

剩余核心问题不是前置分析，而是：

```text
BM25 后的证据排序质量
+ 最终 Ollama 回答生成耗时
+ prompt 结构仍不够干净
```

明早应从 `lawQAAgent.js` 的 `buildPrompt()` 和 `callOllamaStream()` 继续。

## 2026-05-08 继续推进记录

本轮已处理 `backend/src/services/lawQAAgent.js`：

- 重写最终回答 prompt，移除了旧的 `【直接回答】【法律依据】【补充说明】` 三段式要求，现在只要求输出：
  - `【初步判断】`
  - `【还需确认】`
  - `【适用依据】`
  - `【办理建议】`
  - `【风险提示】`
- 压缩最终进入 Ollama 的条文上下文：
  - 默认最终证据条数 `QA_FINAL_CLAUSE_COUNT=4`
  - 默认每条正文截断 `QA_CLAUSE_TEXT_LIMIT=900`
  - 默认最终上下文窗口 `QA_FINAL_CONTEXT_SIZE=8192`
- 降低最终生成预算：
  - 默认 `QA_FINAL_NUM_PREDICT=1600`
  - 可通过 `.env` 覆盖，范围 256-4096
- 给最终 Ollama 流式生成增加 CMD 诊断日志：
  - `[Agent][Prompt] final answer prompt`
  - `[Agent][Ollama] final generation request`
  - `[Agent][Ollama] first token in ...ms`
  - `[Agent][Ollama] stream done`
- 加入第一版政策证据重排：
  - 先取 `QA_POLICY_RERANK_POOL_SIZE=12` 条候选
  - 按标签候选、检索锚点、关键证据词加分
  - 最终只把前 4 条放入 prompt
  - CMD 会打印 `[Agent] Top evidence after policy rerank`

本轮已验证：

```powershell
node -e "import('./backend/src/services/lawQAAgent.js').then(()=>console.log('lawQAAgent import ok'))"
node -e "Promise.all([import('./backend/src/services/lawQAAgent.js'),import('./backend/src/routes/knowledge.js'),import('./backend/src/services/pageIndexNavigator.js'),import('./backend/src/services/policyTagRepository.js')]).then(()=>console.log('imports ok'))"
node .\backend\test_policy_tagger.mjs
node .\backend\test_policy_retrieval_planner.mjs
node .\backend\test_slot_extractor.mjs
node .\backend\test_rule_engine.mjs
```

真实 DB 标签候选验证也通过：

```powershell
cd D:\workplace\zhengcewenda\backend
node -r dotenv/config -e "import('./src/models/mysqlModel.js').then(async ({getPool})=>{ const {findClauseCandidatesByTags}=await import('./src/services/policyTagRepository.js'); const pool=await getPool(); const r=await findClauseCandidatesByTags(pool,{mustTags:['government_procurement','goods','computer'],shouldTags:['open_tender_threshold','centralized_procurement_catalog','framework_agreement']},{limit:5}); console.log(JSON.stringify({count:r.candidateDocIds.length,first:r.candidates[0],trace:r.trace},null,2)); process.exit(0); })"
```

下一步观察重点：

1. 重启后端后，用同一个问题再问一次。
2. 看 CMD 中：
   - promptChars 是否明显降低。
   - first token ms 是多少。
   - totalMs 是多少。
   - Top evidence after policy rerank 是否覆盖目录、公开招标数额标准、非招标审批、实施计划等必要依据。
3. 如果 first token 仍然很慢，下一步继续压缩 prompt、把 `QA_FINAL_NUM_PREDICT` 降到 1000-1200，或增加本地模板化回答 fallback。
4. 如果证据仍不理想，继续做 evidence coverage rerank，不再依赖 BM25 top1 高分作为法律依据充分的判断。

## 2026-05-08 标的物性质识别增强

用户反馈：后端日志虽然能识别 `category:"goods"` 和 `flags.computer:true`，但没有明确展示“买电脑”属于哪类采购对象，担心同样 150 万预算下，电脑采购和营房整修会被同一套规则误判。

本轮已增强：

- `backend/src/services/questionSlotExtractor.js`
  - 新增 `procurementObject` 槽位。
  - 电脑识别为：
    - `primaryCategory: "goods"`
    - `objectType: "computer_equipment"`
    - `objectName: "电脑/计算机设备"`
    - `procurementNature: ["common_office_goods", "office_equipment"]`
  - 营房整修识别为：
    - `primaryCategory: "engineering"`
    - `objectType: "renovation_repair_project"`
    - `objectName: "修缮/装修/整修工程"`
    - `procurementNature: ["construction_project", "renovation_repair"]`
  - 服务器识别为 `it_hardware`，不直接归为办公设备。
  - 软件/信息系统识别为 `it_software_system`。
- `backend/src/services/qaRuleEngine.js`
  - 工程/修缮/整修项目增加独立规则 `engineering-amount-procurement-method`。
  - 工程类项目不会再进入电脑/办公设备规则。
  - 工程类回答会提示先确认工程属性、招标投标法体系适用边界、工程类限额/必须招标标准。
- `backend/src/services/policyIntentAnalyzer.js`
  - 检索标签和检索词使用 `procurementObject.primaryCategory/objectType`。
  - 工程类项目会进入 `engineering` 标签，并追加工程类检索锚点。
- `backend/src/services/lawQAAgent.js`
  - 最终 prompt 的“已识别信息”中加入“标的物性质”。

已验证：

```powershell
node .\backend\test_slot_extractor.mjs
node .\backend\test_policy_retrieval_planner.mjs
node .\backend\test_rule_engine.mjs
node -e "Promise.all([import('./backend/src/services/questionSlotExtractor.js'),import('./backend/src/services/qaRuleEngine.js'),import('./backend/src/services/policyIntentAnalyzer.js'),import('./backend/src/services/lawQAAgent.js')]).then(()=>console.log('imports ok'))"
```

对照样例：

- `150万元采购电脑应该采用什么采购方式？`
  - `category: goods`
  - `objectType: computer_equipment`
  - `procurementNature: common_office_goods / office_equipment`
- `150万元整修营房应该采用什么采购方式？`
  - `category: engineering`
  - `objectType: renovation_repair_project`
  - `mustTags` 包含 `engineering`
  - `excludeTags` 包含 `goods`
  - 不再包含 `computer`

## 2026-05-08 问题路由层与空流修复

用户进一步指出：系统应先判断用户是在问流程、政策、特情、风险、材料，还是不相关问题；不同问题应采用不同拆解方式，不应都套“采购方式判断”。

本轮已完成：

- 新增 `backend/src/services/questionRouter.js`
  - 输出：
    - `domainRelevance`
    - `route`
    - `confidence`
    - `reason`
    - `clarificationNeeded`
    - `clarificationQuestions`
    - `keywords`
  - 已覆盖：
    - `method_decision`
    - `process_guidance`
    - `policy_lookup`
    - `special_scenario`
    - `risk_check`
    - `materials`
    - `off_topic`
- 新增 `backend/test_question_router.mjs`
  - 覆盖样例：
    - 买电脑 150 万
    - 营区绿化 15 万
    - 应急采购怎么规定
    - 评标专家身体不适
    - 单一来源采购材料
    - 今天晚上吃什么
- `backend/src/services/lawQAAgent.js`
  - 接入 `routeQuestion()`。
  - CMD 会输出 `[Agent] Question route: ...`。
  - `off_topic` 不再进入 BM25/LLM，直接给采购相关问题引导。
  - 最终 prompt 增加“问题路由”和“需要澄清”。
  - 修复 Ollama 流式跑完但没有可展示 token 时页面一直卡住的问题：现在会抛出错误并进入已有 fallback。
- `backend/src/services/policyIntentAnalyzer.js`
  - 使用 `slots.questionRoute.route` 修正检索意图。
  - `special_scenario` 进入风险/特情检索路径。
  - `policy_lookup` 进入政策依据检索路径。
  - 绿化类问题追加绿化养护、绿化工程、服务/工程区分检索锚点。
- `backend/src/services/qaRuleEngine.js`
  - 新增 `ambiguous-green-service-or-engineering` 规则。
  - `营区绿化` 这类事项不直接判定服务或工程，而是要求先确认是绿化养护服务还是绿化施工/改造工程。

常见采购对象体系由子智能体扩展并已验收：

- 货物类：电脑/办公设备/家具/车辆/通用设备/专用设备/耗材。
- 服务类：物业/绿化养护/运维/咨询/审计/评估/培训/餐饮/安保。
- 工程类：新建/施工/装修/修缮/整修/绿化工程/营房/维修改造。
- 信息化类：软件/系统/平台/网络/服务器。
- `营区绿化` 被识别为 `ambiguous_green_project`，`procurementNature` 包含 `possible_service` 和 `possible_engineering`。

本轮已验证：

```powershell
node .\backend\test_question_router.mjs
node .\backend\test_slot_extractor.mjs
node .\backend\test_policy_retrieval_planner.mjs
node .\backend\test_rule_engine.mjs
node -e "Promise.all([import('./backend/src/services/questionRouter.js'),import('./backend/src/services/questionSlotExtractor.js'),import('./backend/src/services/qaRuleEngine.js'),import('./backend/src/services/policyIntentAnalyzer.js'),import('./backend/src/services/lawQAAgent.js')]).then(()=>console.log('imports ok'))"
```

下一轮重启后端后重点观察：

- `营区绿化，15万预算，应该怎么弄？`
  - 应出现 `Question route`。
  - `procurementObject.objectType` 应为 `ambiguous_green_project`。
  - `Rule result` 应命中 `ambiguous-green-service-or-engineering`。
  - 回答应先提示“绿化养护服务 vs 绿化施工/改造工程”需要确认，而不是直接套非招标方式。
- `评标过程中专家身体不适怎么办？`
  - 应路由到 `special_scenario`。
- `应急采购是怎么规定的？`
  - 应路由到 `policy_lookup`。
- `今天晚上吃什么？`
  - 应路由到 `off_topic`，不进入 BM25/LLM。

## 2026-05-08 页面回答质量修复

用户观察：后端 CMD 的路由和拆解已经较好，但页面回答仍然差，甚至出现模型只输出半句话的情况。例如：

- `我想搞营区绿化，15万预算，应该怎么弄？` 页面只输出 `预算15万元已...`
- `应急采购是怎么规定的？` 页面输出半句后中断。
- `评标过程中专家身体不适怎么办？` 虽然有完整回答，但引用依据明显不贴合专家身体不适这个特情。

原因判断：

- 本地模型可能把 1600 token 大量消耗在不可见推理内容里，只输出极少量可见文本。
- 后端之前只要 `callOllamaStream()` 不报错，就认为生成成功，没有检查回答是否完整。
- “对象歧义”“特情处置”“政策查询但证据不直接”这几类场景，不适合完全交给 LLM 自由生成。

本轮已修复 `backend/src/services/lawQAAgent.js`：

- 新增回答完整性校验：
  - 至少包含五个栏目：
    - `【初步判断】`
    - `【还需确认】`
    - `【适用依据】`
    - `【办理建议】`
    - `【风险提示】`
  - 字数过短或栏目不完整时，自动改用规则化兜底。
- 新增确定性回答模板：
  - `ambiguous_procurement_object`
    - 例如营区绿化：明确提示先区分绿化养护服务 vs 绿化施工/改造工程。
  - `special_scenario`
    - 例如评标专家身体不适：若没有直接命中专家/评审相关依据，不再硬套采购方式条款。
  - `policy_lookup + urgent`
    - 例如应急采购：先给保守政策检索/适用提示，不再让模型输出半句。
- 流式回答改为先缓冲模型输出并做完整性检查，再发送给前端：
  - 模型输出完整才发送模型答案。
  - 模型输出半句或结构不完整，只发送规则化兜底答案。
- `Ollama` 流式结束但无任何可展示 token 时，仍会进入 fallback。

本轮验证：

```powershell
node -e "import('./backend/src/services/lawQAAgent.js').then(()=>console.log('lawQAAgent import ok'))"
node .\backend\test_question_router.mjs
node .\backend\test_policy_retrieval_planner.mjs
node .\backend\test_rule_engine.mjs
```

重启后端后应观察：

- `营区绿化` 应快速进入 `Deterministic answer used`，不再等待 LLM 生成半句话。
- `评标专家身体不适` 如果检索证据不直接，应使用特情规则化回答，不再引用无关条款当依据。
- `应急采购` 先走稳定政策查询回答，避免模型短输出。

## 2026-05-08 主动问诊式交互改进

用户反馈：缺失信息时，页面回答仍偏“上个时代”，会暴露类似“模型输出不完整，已改用规则化回答”的内部措辞，也会出现“以下是与您的问题最相关的内容”这类呆板摘要。用户期望系统更像想把事办成的智能客服，主动轮询缺失信息，带着用户澄清真实意图后继续完成回答。

本轮已改 `backend/src/services/lawQAAgent.js`：

- 删除面向用户的内部兜底原因：
  - 不再把“模型输出不完整”“已改用规则化回答”“AI 分析暂时不可用”等工程状态写进用户答案。
- 缺信息的 `method_decision` / `process_guidance` 问题直接触发确定性问诊回答：
  - 不再把用户问题交给 LLM 或旧条款摘要主导。
  - 主动列出 2-4 个需要用户补充的问题。
  - 给出可直接复制回复的格式，例如：
    - `事项性质：绿化养护服务 / 绿化施工或改造工程；预算金额：15万；地区或单位层级：XX市市级`
- `ambiguous_procurement_object` 模板改为“先把事项收口”：
  - 说明为什么当前不能马上选采购方式。
  - 给服务路径和工程路径两个分支。
  - 引导用户补充项目属性、地区、单位层级。
- 老 fallback 文案从“以下是与您的问题最相关的内容”改为更自然的“我先把当前能引用的法规依据整理出来”。

已验证：

```powershell
node -e "import('./backend/src/services/lawQAAgent.js').then(()=>console.log('lawQAAgent import ok'))"
node .\backend\test_question_router.mjs
node .\backend\test_policy_retrieval_planner.mjs
node .\backend\test_rule_engine.mjs
```

下一步建议：

- 做真正的多轮状态管理：
  - 后端在 `analysis` 中返回 `clarificationState`。
  - 前端展示“请补充这些信息”的结构化卡片。
  - 用户下一轮只回复“服务，15万，市级单位”时，系统能合并上一轮问题上下文继续判断。

## 2026-05-08 多轮状态管理实现

本轮已实现真正的短期多轮澄清状态管理。

新增：

- `backend/src/services/conversationState.js`
  - 用内存 Map 保存短期会话状态，TTL 30 分钟。
  - `ensureSessionId()`：生成或复用会话 ID。
  - `saveClarificationState()`：保存待澄清问题。
  - `isClarificationResponse()`：判断用户下一句是否像是在补充信息。
  - `buildClarifiedQuestion()`：把上一轮问题和本轮补充合并成有效问题。
  - `clearConversationState()`：问题完成后清理状态。
- `backend/test_conversation_state.mjs`
  - 覆盖：
    - 保存待澄清状态。
    - 识别 `绿化养护服务，市级单位` 为补充信息。
    - 识别 `应急采购是怎么规定的？` 为新问题。
    - 合并问题为 `上一轮问题。用户补充：...`。

后端接入：

- `backend/src/services/lawQAAgent.js`
  - `answerQAStream()` 和 `answerQA()` 入口都会调用 `prepareConversationQuestion()`。
  - 如果当前会话存在待澄清状态，且用户输入像补充信息，则合并为 `effectiveQuestion` 后重新抽槽、路由、检索和回答。
  - `analysis.conversation` 会返回：
    - `sessionId`
    - `isClarificationTurn`
    - `originalQuestion`
    - `effectiveQuestion`
    - `previousState`
  - `done` 事件返回：
    - `sessionId`
    - `clarificationState`
  - 若本轮仍需澄清，保存状态；若已经能继续判断或是新问题，则清理状态。
- `backend/src/routes/knowledge.js`
  - 流式接口读取 `context.sessionId` 并传入 `answerQAStream()`。

前端接入：

- `frontend/src/api/index.js`
  - `askStream(question, callbacks, context)` 支持传入 `context.sessionId`。
  - `done` 回调额外返回 `analysis`、`sessionId`、`clarificationState`。
- `frontend/src/views/PolicyQA.vue`
  - 使用 `sessionStorage` 保存 `policy_qa_session_id`。
  - 每次流式请求都会带同一个 `sessionId`。
  - 收到后端返回的新 `sessionId` 会更新本地会话。

当前支持的多轮示例：

```text
用户：我想搞营区绿化，15万预算，应该怎么弄？
系统：请确认是绿化养护服务还是绿化施工/改造工程，并补充地区或单位层级。
用户：绿化养护服务，市级单位
系统：自动合并为“我想搞营区绿化，15万预算，应该怎么弄？。用户补充：绿化养护服务，市级单位”，重新分析并继续判断。
```

已验证：

```powershell
node .\backend\test_conversation_state.mjs
node .\backend\test_question_router.mjs
node .\backend\test_policy_retrieval_planner.mjs
node -e "Promise.all([import('./backend/src/services/conversationState.js'),import('./backend/src/services/lawQAAgent.js'),import('./backend/src/routes/knowledge.js')]).then(()=>console.log('imports ok'))"
cd frontend
npm.cmd run build
```

限制：

- 目前会话状态是内存态，重启后端会丢失；如果后续需要跨重启、跨设备或多实例部署，应迁移到 Redis/MySQL。
- 前端目前还没有把 `clarificationState` 渲染成专门卡片，只是后端已经能保存和合并状态。
