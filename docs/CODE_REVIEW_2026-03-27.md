# 采购指令系统代码审查报告

生成时间: 2026-03-27
审查范围: backend + frontend 完整代码

> **📌 核心场景**: 离线移植到公司内网目标电脑，导入新采购法规 → 生成 N×M 链路流程 + 智能问答

---

## 一、严重问题（必须修复）

### 0. [离线核心] 金额阈值全部硬编码 — ⚠️ 最关键问题
**文件**: `backend/src/services/knowledgeContextBuilder.js` 第 55-61 行

```javascript
const amountMap = {
  goods: { open_tender: '>=200万元', invite_tender: '>=200万元', competitive_negotiation: '100-200万元', inquiry: '<=100万元', single_source: '特殊情形' },
  service: { open_tender: '>=100万元', invite_tender: '>=100万元', competitive_negotiation: '50-100万元', inquiry: '<=50万元', single_source: '特殊情形' },
  engineering: { open_tender: '>=60万元', invite_tender: '>=60万元', competitive_negotiation: '30-60万元', inquiry: '<=30万元', single_source: '特殊情形' },
  it: { open_tender: '>=100万元', invite_tender: '>=100万元', competitive_negotiation: '50-100万元', inquiry: '<=50万元', single_source: '特殊情形' },
  office: { open_tender: '>=20万元', invite_tender: '>=20万元', competitive_negotiation: '10-20万元', inquiry: '<=10万元', single_source: '特殊情形' },
};
```

**根因**: **这是系统最严重的问题**。不同采购类型、不同采购方式的金额阈值是采购合规的核心依据，但全部写死在代码里。一旦法规更新（比如国务院调整招标限额标准从200万到400万），必须改代码才能更新系统。

**离线部署影响**: 目标电脑无法联网，法规更新后必须重新打包代码+数据库才能同步金额标准。

**修复方案**: 
1. 在 `procurement_methods` 表增加 `amount_threshold` 字段（存 `{"goods": "≥200万", "service": "≥100万", ...}` 这样的JSON）
2. `buildKnowledgeContext` 从数据库读取金额阈值
3. 前端首页 `methodConditions` 也改为从 `/api/procurement/matrix` 动态读取
4. **或在法规导入时**由 LLM 自动识别文档中的金额标准写入 `procurement_methods.amount_threshold`

---

### 1. [BUG] category 格式不匹配 — v3.4 已部分修复但 SQL 仍有问题
**文件**: `backend/src/services/knowledgeContextBuilder.js` 第 147 行

```javascript
// 写入时:
category: methodObj.id,           // "open_tender"  ← 注意没有 "method-" 前缀
// 但前端 ProcessFlow.vue 过滤用的是:
category = `method-${tabName}`   // "method-open_tender"  ← 有 "method-" 前缀
```

**现状**: DESIGH.md v3.4 说已修复 category 前缀问题，但实际 `knowledgeContextBuilder.js` 第147行写入仍然是 `methodObj.id`（无前缀），而 `ProcessFlow.vue` 第179行过滤仍用 `method-${tabName}`（有前缀）。**两边仍然对不上**。

**影响**: 链路生成后前端流程图查不到任何节点。

**修复**: 写入时统一加前缀 `method-${methodObj.id}`，或两边都去掉前缀统一。

---

### 2. [BUG] 流程节点 SQL 查询逻辑混乱
**文件**: `backend/src/routes/processes.js` 第 13-35 行

```javascript
// 问题：method 参数进来后，applicable_types 的 LIKE 查询逻辑不清楚
// 实际 category 字段存的是 "open_tender"，但 applicable_types 存的是 JSON数组 [typeObj.id]
// 当 method 有值时，代码尝试从 procurement_methods 找 applicable_types，但这个字段是给谁用的？
// 而且 if/else if 分支有遗漏：method 有值但 matched 为 falsy 时，SQL 会多一个空的 OR 条件
```

**修复**: 重写为清晰的两步查询：
```javascript
// 步骤1：根据 method 找所有适用的采购类型
// 步骤2：用这些类型过滤 process_nodes.applicable_types
```

---

### 3. [BUG] AnimatedFlow 用硬编码假数据
**文件**: `frontend/src/views/AnimatedFlow.vue`

**影响**: 动画演示跟真实数据库完全脱节。离线部署后，用户以为看到了实际流程，其实只是开发时的演示数据。

**修复**: 从 `/api/processes/nodes?method=open_tender` 等 API 加载真实节点数据，按部门角色渲染。

---

### 4. [BUG] 链路生成无进度反馈
**文件**: `backend/src/routes/knowledge.js` 第 183 行

```javascript
res.json({ success: true, message: '开始生成链路...' });  // 立即返回
setImmediate(async () => { /* 后台 fire-and-forget，无任何推送 */ });
```

**离线部署影响**: 法规导入后点"生成链路"，可能需要 5-10 分钟（16组×LLM调用），用户完全不知道进度，可能以为卡死。

**修复**: 
1. 在 `import_tasks` 表增加 `flow_generation_status` 字段
2. `autoGenerateAllFlows` 每组完成时更新进度
3. 前端 3 秒轮询 `/api/import/:id/status` 显示进度条
4. 参考 DESIGH.md v3.3 设计：`进度通过轮询 /api/import/:id/status 获取`

---

## 二、中等问题

### 5. [离线] LLM 不可用时系统完全降级
**文件**: `ragService.js`、`situationScorer.js`

**问题**: `LLM_ENABLED=false` 时，情形相似度退化为关键词匹配（score<0.2 直接跳过），导致大部分法规被过滤，链路生成Prompt没有参考内容。

**离线部署影响**: 目标电脑 Ollama 可能未启动或模型未安装，系统表现为"法规导入成功但链路生成全是空的、智能问答全是套话"。

**修复**: 
1. 增加启动自检：Ollama 连接不上时给出明确警告
2. 增加纯规则匹配模式（基于关键词权重表+金额标准），不依赖 LLM 也能给出合理链路
3. 在 Admin.vue LLM配置 tab 增加连接状态指示

---

### 6. [UI] Home.vue 金额标准仍从硬编码读取
**文件**: `frontend/src/views/Home.vue` 第 67-74 行

**问题**: 虽然 v3.4 说首页已改为动态加载，但 `methodConditions` 仍然是硬编码对象，未从后端读取。

**修复**: 前端从 `/api/procurement/matrix` 的 `methods` 数据中读取 `amount` 字段显示。

---

### 7. [UI] PolicyQA.vue 法规数量硬编码
**文件**: `frontend/src/views/PolicyQA.vue` 第 156 行

```html
<span class="source-count">9</span>  <!-- 硬编码为9条 -->
```

**修复**: 从 `/api/knowledge/stats` 动态获取 `regulations` 数量。

---

### 8. [SEC] 管理密码硬编码
**文件**: 
- `frontend/src/router/index.js`: `const ADMIN_PASSWORD = '1qaz2wsx'`
- `backend/src/routes/knowledge.js`: `const ADMIN_PASSWORD = process.env.ADMIN_CLEAR_PASSWORD || '1qaz2wsx'`

**离线部署影响**: 代码库可能带密码提交到内网代码服务器（如果内网有Git），密码泄露。

**修复**: 
- 前端: 改用后端验证 `/api/settings/check-password`
- 后端: 强制要求环境变量，不提供默认值

---

### 9. [CODE] 死 import + 重复注释
**文件**: `backend/src/services/flowGenerator.js` 第 5 行

```javascript
import { conflictDetector } from './conflictDetector.js';  // 导入了但从未使用
```

**文件**: `backend/src/routes/knowledge.js` 第 98-102 行

```javascript
// ========== 增强问答，优先使用知识库（RAG），回退到 regulations ==========
// ========== 增强问答，优先使用知识库（RAG），回退到 regulations ==========
// 重复注释块
```

---

### 10. [ARCH] 4×4 矩阵未真正正交
**现象**: 用户选类型→金额→跳转流程图，但流程图页面是按 method (tab) 切换，不是直接展示 type×method 的精确格子。

**期望**: 选"物资采购 + 100-200万"应直接展示竞争性谈判链路，而不是让用户自己切换 tab。

**修复**: `goToProcess` 跳转时传递 `type` + `method` 两个参数，后端直接查对应格子，前端不需要 tab 切换。

---

## 三、安全与部署问题

### 11. [离线] 缺少 Ollama 部署和模型安装文档
**问题**: 目标电脑是离线内网，无文档情况下很难正确配置 Ollama。

**缺失**:
- 没有 `docs/OLLAMA_SETUP.md`
- 没有 embedding 模型（nomic-embed-text）安装说明
- 没有 Ollama 是否在运行的启动检查
- `.env.example` 文件缺失

**修复**: 创建 `docs/OLLAMA_OFFLINE_SETUP.md`，包含：
- Ollama 下载和安装（离线安装包）
- 模型拉取命令（`ollama pull qwen2.5:7b`，需预先下载好模型文件）
- 验证命令（`ollama list` + `curl localhost:11434/api/tags`）
- 开机自启配置

---

### 12. [离线] Word 导入依赖 python-docx
**文件**: `backend/src/services/wordImportService.js`

**问题**: 法规导入用 Python 脚本解析 `.docx`，但目标电脑可能没装 Python 或缺库。

**检查**: 确认 `python-docx` 是否在离线包中，或改用 Node.js 的 `mammoth`（已在 `compilationService.js` 使用）。

---

## 四、数据库设计问题

### 13. [DB] `applicable_types` JSON 数组 LIKE 查询隐患
**表**: `process_nodes.applicable_types`

```sql
-- 存的是 JSON 数组字符串: ["goods","service"]
-- 查询用 LIKE '%goods%'，不准确（比如 "goods_service" 也会被匹配）
```

**紧急程度**: 中（当前数据量小还能凑合）

**修复**: 改用专门关联表 `process_node_types (node_id, type_id)`。

---

### 14. [DB] 缺少流程版本管理
**问题**: 每次重新生成链路直接 DELETE + INSERT，旧链路完全丢失，无法回滚。

**离线部署影响**: 如果导入新法规后链路生成质量下降，无法恢复到之前版本。

**修复**: 增加 `flow_versions` 表或 `is_current` 字段。

---

## 五、优先级排序（按离线核心场景调整）

| 优先级 | 编号 | 问题 | 离线影响 |
|--------|------|------|---------|
| **P0** | #0 | 金额阈值全硬编码 | 法规更新后系统完全不可用，必须改代码 |
| **P0** | #1 | category 格式不匹配 | 生成的链路前端完全看不到 |
| **P0** | #2 | SQL 查询逻辑错误 | tab 切换查不到节点 |
| **P0** | #4 | 链路生成无进度反馈 | 用户以为卡死，无法确认是否完成 |
| **P1** | #5 | LLM 离线不可用时系统降级 | 智能问答和链路生成效果极差 |
| **P1** | #6 | Home.vue 金额仍硬编码 | 法规更新后前端不同步 |
| **P1** | #3 | AnimatedFlow 假数据 | 用户被误导，以为看到了真实流程 |
| **P1** | #8 | 密码硬编码 | 内网安全风险 |
| **P2** | #10 | 4×4 矩阵不正交 | 用户引导体验差 |
| **P2** | #11 | 缺少 Ollama 离线文档 | 目标电脑无法正确部署 |
| **P2** | #13 | JSON 数组 LIKE 查询 | 数据量大了会出问题 |
| **P3** | #7 | PolicyQA 法规数量硬编码 | UI 不准确 |
| **P3** | #9 | 死代码 | 维护困难 |
| **P3** | #12 | Word 导入 Python 依赖 | 离线环境可能缺失 Python |
| **P3** | #14 | 缺少版本管理 | 无法回滚链路 |

---

## 六、分阶段整改路线（针对离线部署）

### 第一阶段：让链路能正常工作（2小时内）
1. **修 category 格式** (#1) — 让链路能显示出来
2. **修 SQL 查询** (#2) — 让 tab 切换真正过滤
3. **修链路生成进度** (#4) — 让用户知道进度

### 第二阶段：离线可用性（半天）
4. **金额阈值动态化** (#0) — 核心合规需求
5. **LLM 离线降级方案** (#5) — 保证无网时链路生成质量
6. **Ollama 离线部署文档** (#11) — 目标电脑能正确安装配置
7. **AnimatedFlow 对接真实API** (#3) — 不误导用户

### 第三阶段：体验和完善（1-2天）
8. Home.vue 金额动态读取 (#6)
9. 密码从环境变量 (#8)
10. 4×4 矩阵正交 (#10)
11. 清理死代码 (#9)

---

## 二、中等问题

### 6. [ARCH] 4×4 矩阵流程未真正正交展示
**现象**: 首页引导用户选类型→金额→跳转流程图，但流程图页面按 method (tab) 切换，而不是类型×方式的 4×4 矩阵。

**期望**: 用户选择"物资采购 + 100-200万"后，应直接看到"竞争性谈判"这一组链路，而不是让用户自己在 tab 里选。

**现状**: `ProcessFlow.vue` 的 `onTabChange` 按 method 过滤，`Home.vue` 的 `goToProcess` 只传了 `category`（method代码）和 `type`。

**修复建议**: 
- 方案A: 流程图 URL 包含 type+method 两个参数，后端直接查对应的那组节点
- 方案B: 改为 4×4 网格展示，每格是一个独立的流程卡片

---

### 7. [ARCH] 法规优先级智能排序依赖 LLM
**文件**: `backend/src/services/situationScorer.js`

```javascript
// LLM判断相似度（当向量服务不可用时）
async llmSimilarity(query, regulation) {
  // 每次都调 LLM，成本高且慢
  // 而且 LLM 不启用时（LLM_ENABLED=false）整个系统降级严重
}
```

**问题**: 无 LLM 时退化为纯关键词匹配（score=0.3 以下直接跳过），导致大部分法规被过滤。

**建议**: 增加纯规则匹配模式（基于关键词权重表），不依赖 LLM 也能给出合理的优先级排序。

---

### 8. [UI] PolicyQA.vue 法规数量硬编码
**文件**: `frontend/src/views/PolicyQA.vue` 第 156 行

```html
<span class="source-count">9</span>  <!-- 硬编码为9条 -->
```

**修复**: 从 `stats` API 动态获取 `regulations.count`。

---

### 9. [PERF] `generate-flows-from-kb` 无实时反馈
**文件**: `backend/src/routes/knowledge.js` 第 183 行

```javascript
// 立即返回，让前端开始轮询
res.json({ success: true, message: '开始生成链路...' });

// 后台执行（fire-and-forget）
setImmediate(async () => {
  // 长时间运行，前端完全不知道进度
  // 只在最后 console.log，没有任何推送机制
});
```

**问题**: 用户点了"生成链路"后不知道进度，可能以为卡死了。

**修复**: 改为:
- 方案A: 返回 task_id，前端轮询 `/api/priority/flow/tasks/:id`
- 方案B: 用 Server-Sent Events (SSE) 实时推送进度
- 方案C: 至少在数据库记录进度，前端 3-5 秒轮询一次

---

### 10. [CODE] 死代码块（Duplicate Code）
**文件**: `backend/src/routes/knowledge.js` 第 98-102 行

```javascript
// ========== 增强问答，优先使用知识库（RAG），回退到 regulations ==========
// ========== 增强问答，优先使用知识库（RAG），回退到 regulations ==========
// 这两行注释出现了两次，中间夹着一段被注释掉的代码
```

**清理**: 删除重复注释和死代码。

---

## 三、安全与部署问题

### 11. [SEC] 管理密码硬编码
**文件**: 
- `frontend/src/router/index.js` 第 6 行: `const ADMIN_PASSWORD = '1qaz2wsx'`
- `backend/src/routes/knowledge.js` 第 201 行: `const ADMIN_PASSWORD = process.env.ADMIN_CLEAR_PASSWORD || '1qaz2wsx'`

**问题**: 密码写在代码里，提交到 Git 就泄露了。

**修复**: 
- 前端: 改用后端验证，登录成功后存 session
- 后端: 强制从环境变量读取，不提供默认值

---

### 12. [DEP] 离线部署缺少依赖说明
**问题**: 系统设计为离线环境使用 Ollama，但:
- 没有检查 Ollama 是否在运行
- 没有 embedding 模型安装指引（nomic-embed-text）
- `.env` 示例文件缺失

**建议**: 添加 `docs/OLLAMA_SETUP.md` 说明如何安装配置离线模型。

---

## 四、数据库设计问题

### 13. [DB] `applicable_types` 字段设计不规范
**表**: `process_nodes`

```sql
applicable_types JSON  -- 存 ['goods', 'service'] 但实际存的是字符串ified JSON
```

**问题**: 
- JSON 数组用 `LIKE '%goods%'` 查询不准确（比如 'goods' 会匹配 'goods_service')
- 应该用专门的关联表 `process_node_types` 存储多对多关系

**紧急程度**: 中（当前数据量小，LIKE 还能凑合）

---

### 14. [DB] 缺少流程版本管理
**问题**: 每次重新生成链路直接 DELETE + INSERT，旧链路完全丢失，无法回滚。

**建议**: 增加 `flow_versions` 表或 `is_current` 字段。

---

## 五、优先级排序建议

| 优先级 | 问题编号 | 问题 | 影响 |
|--------|----------|------|------|
| P0 | #3 | AnimatedFlow 硬编码假数据 | 用户看到的是假流程，严重误导 |
| P0 | #2 | category 格式不匹配 | 流程图查不到节点，一直空白 |
| P0 | #1 | SQL 查询逻辑错误 | 节点过滤失效 |
| P1 | #6 | 4×4 矩阵未正交 | 用户引导与实际流程脱节 |
| P1 | #9 | 生成链路无进度反馈 | 用户体验差 |
| P1 | #11 | 密码硬编码 | 安全风险 |
| P2 | #7 | 优先级排序过度依赖 LLM | 离线环境下效果差 |
| P2 | #5 | 金额标准硬编码 | 法规更新后不同步 |
| P2 | #13 | JSON 数组查询不准确 | 数据大了会出问题 |
| P3 | #8 | 法规数量硬编码 | UI 显示不准确 |
| P3 | #10 | 死代码 | 维护困扰 |
| P3 | #12 | 缺少离线部署文档 | 落地困难 |
| P3 | #4 | 冲突检测器不存在 | 潜在启动报错 |
| P3 | #14 | 缺少版本管理 | 无法回滚 |

---

## 六、推荐整改路线

### 紧急修复（2小时内）
1. 修复 `knowledgeContextBuilder.js` 的 category 格式 (#2)
2. 修复 `processes.js` 的 SQL 查询 (#1)
3. 用真实数据替换 `AnimatedFlow.vue` 的假数据 (#3)

### 短期优化（1-2天）
4. 实现链路生成进度反馈机制 (#9)
5. 修复管理密码硬编码 (#11)
6. 实现 Home.vue 的 type×method 精确路由 (#6)

### 中期重构（1周）
7. 重构 `applicable_types` 为关联表 (#13)
8. 增加流程版本管理 (#14)
9. 添加离线 LLM 配置文档 (#12)
10. 增加规则引擎作为 LLM 的降级方案 (#7)
