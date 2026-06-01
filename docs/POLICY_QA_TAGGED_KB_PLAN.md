# 政策问答标签化知识库改造计划

## 目标

把当前“条款文本检索 + LLM 生成”的问答链路，升级为“导入时结构化标注 + 问答时意图规划 + 标签过滤 + 条款精检 + 规则约束回答”。

核心原则：

- 法规导入时主动拆解、标注、建索引，不把理解压力全部留给运行时 LLM。
- 标签必须来自预定义 taxonomy，LLM 只能选择和补充候选，不允许自由造标签。
- 用户问题先做结构化意图分析和检索计划，再进入 BM25/PageIndex。
- 规则引擎负责可确定结论，LLM 负责受约束表达。
- 缺少地区、目录状态、限额标准等关键事实时，不给最终性结论。

## 目标链路

### 导入链路

```text
法规原文
-> 章节/条款拆分
-> 规则标注
-> 可选 LLM 标注补充
-> taxonomy 校验
-> regulation_clause_tags / policy_index_nodes
-> BM25 刷新
```

### 问答链路

```text
用户问题
-> 槽位抽取
-> 规则初判
-> 意图分析
-> 检索计划
-> 标签过滤候选条款
-> PageIndex-like 导航
-> BM25 精检
-> 证据约束 prompt
-> LLM 输出
```

## 标签 taxonomy

第一阶段采用代码配置，后续可迁移到数据库。

建议维度：

- `domain`：政府采购、财政管理、合同管理、质疑投诉、监督检查、工程招标
- `subject`：货物、服务、工程、信息化、办公设备、电脑、服务器、软件
- `method`：公开招标、邀请招标、竞争性谈判、竞争性磋商、询价、单一来源、框架协议、协议供货、电子卖场
- `decision`：采购方式选择、限额标准判断、集中采购目录、采购流程、材料清单、审批备案、风险合规、法律依据
- `scenario`：紧急、涉密、进口、续采、废标、变更方式、唯一供应商、分包
- `threshold`：采购限额标准、分散采购限额、公开招标数额标准、预算金额、合同金额
- `clause_role`：定义、原则、适用条件、程序要求、禁止性规定、审批要求、法律责任、信息公开
- `level`：国家法规、部门规章、地方政策、内部制度

## 数据库设计

第一阶段不破坏现有 `regulations` 结构，新增独立表。

```sql
CREATE TABLE policy_tags (
  id VARCHAR(64) PRIMARY KEY,
  dimension VARCHAR(50) NOT NULL,
  label VARCHAR(100) NOT NULL,
  description VARCHAR(500),
  aliases JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_dimension_label (dimension, label),
  INDEX idx_dimension (dimension)
);

CREATE TABLE regulation_clause_tags (
  id VARCHAR(36) PRIMARY KEY,
  regulation_id VARCHAR(36) NOT NULL,
  parent_regulation_id VARCHAR(36),
  tag_id VARCHAR(64) NOT NULL,
  dimension VARCHAR(50) NOT NULL,
  label VARCHAR(100) NOT NULL,
  confidence DECIMAL(5,4) DEFAULT 1.0000,
  source VARCHAR(50) DEFAULT 'rule',
  evidence VARCHAR(500),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_clause_tag (regulation_id, tag_id),
  INDEX idx_regulation (regulation_id),
  INDEX idx_parent (parent_regulation_id),
  INDEX idx_tag (tag_id),
  INDEX idx_dimension_label (dimension, label)
);
```

## 实施阶段

### Phase 2.1 最小标签化闭环

任务：

1. 新增 `policyTaxonomy.js`。
2. 新增 `policyTagger.js`，用规则给条款打多维标签。
3. 新增 `policyTagRepository.js`，自动建表、upsert taxonomy、保存条款标签、按标签查候选。
4. 新增 `policyIntentAnalyzer.js` 和 `policyRetrievalPlanner.js`。
5. 在导入/迁移条款后保存标签。
6. 在问答时用检索计划的 tags 先过滤候选，再交给 PageIndex/BM25。

验收：

- “150万元电脑采购怎么弄”能产出 `subject:电脑/办公设备/货物`、`decision:采购方式选择`、`threshold:公开招标数额标准`、`method:框架协议/协议供货/公开招标` 等候选标签。
- 如果标签表为空，问答链路能自动降级到现有 PageIndex + BM25。
- 后端模块加载通过，前端构建通过。

### Phase 2.2 批量重建与可观测性

任务：

1. 新增标签重建脚本。
2. 管理端增加“重建标签索引”入口。
3. 保存检索计划和标签过滤 trace。
4. 建立 golden cases。

### Phase 2.3 LLM 离线标注补充

任务：

1. 给导入流程增加可选 LLM 标注。
2. LLM 只输出 taxonomy 中允许的标签。
3. 对 LLM 输出做 JSON schema 校验和规则交叉验证。

## 风险控制

- 不在第一阶段删除或改写原始法规正文。
- 不强依赖 LLM 标注，规则标注必须能独立工作。
- 标签过滤无结果时必须回退全文检索。
- 不把 BM25 分数当成法律结论置信度。
- 回答必须暴露“还需确认”的关键条件。
