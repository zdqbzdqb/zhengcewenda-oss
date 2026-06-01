# 采购指引系统 - 产品设计文档

> 更新：2026-03-21
> 版本：v3.6

---

## 一、系统定位

本系统面向**单位内部采购经办人员**，解决"第一次办采购，不知道找谁、准备什么材料、流程怎么走"的问题。

目标：**一个采购事项进来，能给出准确流程 + 所需资料 + 政策依据 + 智能问答**

---

## 二、核心功能架构

```
用户侧：
  首页（类型选择）→ 流程图 → 政策问答
管理侧：
  LLM配置 | 流程节点(N×M动态矩阵) | 流程关系 | 知识库 | 链路生成 | 冲突审查 | 法规导入(含变更检测) | 系统配置

底层服务：
  智能优先级（情形相似度+层级权重+上位法检查）
  冲突检测
  链路生成（基于知识库，动态N×M）
  RAG检索（知识库优先，regulations回退）
  Word导入（解析+分块+LLM结构化）
  法规变更检测（LLM对比检测，changelog记录）
```

---

## 三、采购分类体系（开放式 N×M 矩阵）

> **v3.3 重大变更**：从固定 4×4 改为动态开放式。类型和方式不再写死，从数据库读取，可随法规导入自动扩展。

**采购类型**（存储于 `procurement_types` 表，动态扩展）
| ID | 名称 | 范围 |
|----|------|------|
| goods | 物资采购 | 办公设备、家具、日用品 |
| service | 服务采购 | 咨询、运维、培训、安保 |
| engineering | 工程采购 | 基建、维修、装修、绿化 |
| it | IT采购 | 硬件、软件、系统集成 |
| office | 办公采购 | 耗材、小额零星 |

**采购方式**（存储于 `procurement_methods` 表，动态扩展）
| ID | 名称 | 适用类型 |
|----|------|----------|
| open_tender | 公开招标 | goods/service/engineering/it |
| invite_tender | 邀请招标 | goods/service/engineering/it |
| competitive_negotiation | 竞争性谈判 | goods/service/engineering/it |
| inquiry | 询价采购 | goods |
| single_source | 单一来源 | goods/service/engineering/it |

**法规变更检测机制**
- 新法规导入时，LLM 自动识别文档中的采购类型和方式
- 与现有 `procurement_types` / `procurement_methods` 对比，生成变更记录
- 变更写入 `regulation_changelog` 表（状态：pending）
- 管理员审核确认后，自动入库

**类型 × 方式 = 16 个格子**，每个格子对应一条具体流程。

---

## 四、知识库表（knowledge_base）

| 字段 | 说明 |
|------|------|
| id | 主键 |
| question | 标题/问题 |
| answer | 内容摘要 |
| category | 分类路径（如"业务运行篇 > 物资采购 > 综合管理"） |
| regulation_id | 关联 regulations 表 ID |
| parent_id | 父节点 ID（树父子关系） |
| level | 层级深度（0=根） |
| sort_order | 同级排序 |
| import_session | 导入会话 ID（批次隔离） |
| source_file | 来源文件 |
| char_count | 字符数 |

**树状结构**：通过 `parent_id` + `level` 构建树，与 Word 大纲层级一一对应。

---

## 五、智能优先级体系

```
最终得分 = 情形相似度(60%) + 层级权重(40%)

优先级分层：
  🔴 一级优先（直接适用）— 高度匹配的上位法
  🟠 二级优先（优先适用）— 高度匹配，需确认不冲突
  🟡 三级候选（候选适用）— 情形高度相关，需反向对照上位法
  🟢 四级参考 — 部分相关
  ⚪ 五级背景 — 情形关联度低

相似度三层：向量 > LLM > 关键词（Jaccard）
```

---

## 六、法规导入流程

```
Word 法规汇编（800页/60万字）
    ↓ Step 1: 上传
    ↓ Step 2: python-docx 解析，提取大纲层级
    ↓ Step 3: 检测目录树（Toc）
    ↓ Step 4: 智能分块（≤2000字/块）
    ↓ Step 5: 分批 LLM 处理（每批10块）
         - 提取标题/分类标签/关键词/流程节点
    ↓ Step 6: 写入数据库
         - regulations（全文）
         - knowledge_base（树状 + import_session 隔离）
         - process_nodes（自动关联流程节点）
    ↓
知识库（树状）+ 流程节点（按类型×方式归类）
```

**导入会话隔离**：每次导入生成独立 `import_session`，按批次删除，不影响其他数据。

---

## 七、一键初始化机制

**触发时机**：法规导入完成后，点击"一键初始化"按钮。

```
Step 5: 法规导入完成
  ↓ 点击"一键初始化"
Step 6: 批量链路生成（4种类型 × 4种方式 = 16种情形）
  - 每个情形从 knowledge_base 取相关条目构建 context
  - 调用 LLM 生成流程 JSON，写入 process_nodes 表
  - 实时进度："正在生成 物资采购 × 公开招标..."
  ↓
Step 7: 初始化完成（显示成功/失败数量）
```

**技术要点**：
- `knowledgeContextBuilder.js` 的 `autoGenerateAllFlows()` 实现
- 每种情形间隔 2 秒，避免 Ollama 过载
- 进度通过轮询 `/api/import/:id/status` 获取
- 写入使用 `ON DUPLICATE KEY UPDATE`，幂等可重复执行

---

## 八、政策问答机制

**检索优先级**：
1. `knowledge_base` 表（法规导入后的树状知识库）— 优先
2. `regulations` 表（散表上传数据）— 回退补充

**RAG 检索**（`ragService.searchKnowledgeBase()`）：
- 关键词匹配 + 层级加权
- 树状层级信息（parent_id path）作为 context 传给 LLM

**返回结构**：
```json
{
  "sources": [{
    "id": "...",
    "title": "...",
    "path": ["业务运行篇", "物资采购", "综合管理"],
    "source": "knowledge_base",
    "relevance": 0.85
  }],
  "meta": {
    "using_knowledge_base": true,
    "kb_count": 3,
    "reg_count": 1
  }
}
```

---

## 九、功能完成度

| 功能 | 状态 | 版本 |
|------|------|------|
| 首页引导（类型×金额） | ✅ 完成 | v1.0 |
| 流程图展示 | ✅ 完成 | v1.0 |
| 智能优先级体系 | ✅ 完成 | v3.2 |
| 冲突检测 | ✅ 完成 | v1.0 |
| 链路生成 | ✅ 完成 | v1.0 |
| 政策智能问答 | ✅ 完成 | v3.2+ |
| 法规导入（Word→知识库） | ✅ 完成 | v3.2 |
| 知识库树状展示 | ✅ 完成 | v3.2 |
| 流程节点 N×M 动态矩阵 | ✅ 完成 | v3.3 |
| 链路生成对接 knowledge_base | ✅ 完成 | v3.2+ |
| RAG 对接 knowledge_base | ✅ 完成 | v3.2+ |
| 一键初始化（动态N×M） | ✅ 完成 | v3.3 |
| 法规变更检测 | ✅ 完成 | v3.3 |
| 开放式类型×方式体系 | ✅ 完成 | v3.3 |

---

## 十、技术架构

### 10.1 后端服务

| 文件 | 职责 |
|------|------|
| `priorityService.js` | 智能优先级计算 |
| `situationScorer.js` | 情形相似度引擎 |
| `conflictDetector.js` | 法规冲突检测 |
| `flowGenerator.js` | 流程链路生成 |
| `ragService.js` | RAG 检索（含 searchKnowledgeBase） |
| `wordImportService.js` | Word 文档解析与分块 |
| `knowledgeContextBuilder.js` | 知识库上下文构建 + 动态批量链路生成 |
| `changelogService.js` | 法规变更检测（v3.3 新增） |
| `procurementModel.js` | 类型/方式/变更记录的 Repository（v3.3 新增） |

### 10.2 数据库表

| 表名 | 用途 |
|------|------|
| `regulations` | 法规全文 |
| `knowledge_base` | 树状知识库（含层级结构） |
| `process_nodes` | 流程节点（applicable_types + category 归类） |
| `node_relationships` | 流程节点连线 |
| `priority_hierarchy` | 法规层级权重配置 |
| `import_tasks` | 导入任务状态追踪 |
| `procurement_types` | 采购类型表（可动态扩展，v3.3） |
| `procurement_methods` | 采购方式表（可动态扩展，v3.3） |
| `regulation_changelog` | 法规变更记录（v3.3 新增） |

### 10.3 API 路由

| 路由 | 方法 | 说明 |
|------|------|------|
| `/api/knowledge/tree` | GET | 获取树状知识库 |
| `/api/knowledge/qa/ask-enhanced` | POST | 智能问答（RAG） |
| `/api/import/upload` | POST | 上传 Word 文件 |
| `/api/import/:id/parse` | POST | 解析文档结构 |
| `/api/import/:id/structure` | POST | 分块 |
| `/api/import/:id/process` | POST | 启动 LLM 处理 |
| `/api/import/:id/auto-init` | POST | 一键初始化（动态N×M链路生成） |
| `/api/import/:id/status` | GET | 任务状态轮询 |
| `/api/import/tasks` | GET | 导入任务列表 |
| `/api/processes/nodes` | GET | 按类型×方式查流程节点 |
| `/api/priority/score` | POST | 情形相似度查询 |
| `/api/procurement/matrix` | GET | 获取类型×方式矩阵（v3.3） |
| `/api/procurement/method-by-amount` | GET | 根据金额推荐采购方式（v3.4） |
| `/api/procurement/types` | GET/POST/PUT/DELETE | 采购类型 CRUD（v3.3） |
| `/api/procurement/methods` | GET/POST/PUT/DELETE | 采购方式 CRUD（v3.3） |
| `/api/procurement/changelog` | GET | 变更记录列表（v3.3） |
| `/api/procurement/changelog/pending` | GET | 待审核变更（v3.3） |
| `/api/procurement/changelog/:id/approve` | POST | 批准变更（v3.3） |
| `/api/procurement/changelog/:id/reject` | POST | 拒绝变更（v3.3） |

---

---

## 十一、版本更新记录

### v3.6（2026-03-21）
**多部门链路可视化（已验证通过）**
- ✅ 流程图真实展示需求部门/采购部门/财务部门/法务部门/评标委员会/监察部门/供应商/分管领导的多部门协作
- ✅ 每个节点卡片顶部显示部门徽章，节点名称体现具体操作（如"财务部门预算审核"、"评标委员会组织开标评标"）
- ✅ 部门拆分渲染：`owner_dept` 支持"/"分隔多部门，每个子部门渲染独立卡片
- ✅ `sort_order` Fallback 连线：节点无关系数据时按排序自动生成顺序连线
- ✅ 管理页签精简：移除链路生成/冲突审查/系统配置 tab，现为 LLM配置/流程节点/流程关系/知识库/法规导入 5个模块

### v3.5（2026-03-21）
**多部门链路 Prompt 重写**
- ✅ `knowledgeContextBuilder.js`：`generateSingleFlow` Prompt 重写
- ✅ 新增 `DEPT_INFO` 常量：定义8种核心部门角色（需求部门/采购部门/财务部门/法务部门/评标委员会/监察部门/供应商/分管领导）
- ✅ `owner_dept` 强制多部门协作：需求确认→需求部门，预算审核→财务部门，评标→评标委员会，禁止全部归"采购部门"
- ✅ `required_docs` 强制填写实际资料清单

### v3.4（2026-03-21）
**首页动态化 + 流程图节点过滤修复**
- ✅ 首页 `Home.vue`：`mounted()` 硬编码数据 → 动态加载 `/api/procurement/matrix`，支持法规导入后自动更新
- ✅ `ProcessFlow.vue`：category 过滤值缺少 `method-` 前缀，导致节点全部为0
- ✅ `ProcessFlow.vue`：添加"邀请招标"tab（5种方式全量支持）
- ✅ `ProcessFlow.vue`：`getTypeName` 增加 office 类型支持
- ✅ `Home.vue`：`methodConditions` 增加 office 金额映射
- ✅ `Home.vue`：IT采购竞争性谈判阈值修正为 100-200万
- ✅ 后端 `procurement.js`：`GET /api/procurement/method-by-amount` 根据金额返回推荐方式

### v3.3（2026-03-20）
**动态 N×M 矩阵架构**
- ✅ `procurement_types` / `procurement_methods` 表替代硬编码
- ✅ 法规导入自动识别 N×M 类型/方式
- ✅ 变更检测 + changelog 记录
- ✅ 节点按 type×method 过滤（`applicable_types` 字段）

### v3.2（2026-03-19）
**链路生成 + 智能flow**
- ✅ `knowledgeContextBuilder.js`：基于知识库生成 N×M 链路
- ✅ `generateSingleFlow`：每条链路生成 start/step/end 节点
- ✅ 管理员可查看每条 type×method 链路的节点数量矩阵
- ✅ 前端 `Admin.vue`：节点数量矩阵展示

*更新日期：2026-03-21*
*版本：v3.6*
