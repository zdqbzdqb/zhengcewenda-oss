# 采购指令系统整改方案（终稿）

> **编制日期**: 2026-03-27
> **版本**: v1.0
> **编制人**: 悟空
> **适用范围**: 离线移植到公司内网目标电脑，导入新采购核心法规 → 生成 N×M 链路流程 + 智能问答

---

## 一、问题总览

共发现 **16 个问题**，按影响程度分为 P0/P1/P2/P3 四级：

| 优先级 | 数量 | 问题类型 |
|--------|------|----------|
| P0 | 4 | 阻断性问题（链路完全无法工作） |
| P1 | 5 | 核心功能缺陷（影响离线可用性） |
| P2 | 5 | 体验/安全隐患 |
| P3 | 3 | 代码质量/维护性问题 |

---

## 二、P0 严重问题（必须立即修复）

### 问题0 [离线核心] 金额阈值全硬编码 ⚠️ 最关键
**影响级别**: ⬛⬛⬛⬛⬛  
**文件**: `backend/src/services/knowledgeContextBuilder.js` 第 55-61 行

**问题描述**:  
金额标准（哪些金额走招标、哪些走竞争性谈判）是采购合规的核心依据，目前全部写死在代码里。一旦国家调整招标限额标准（例：货物公开招标从200万改到400万），系统完全无法自适应，必须改代码+重新打包。

```javascript
// 当前状态：全硬编码
const amountMap = {
  goods: { open_tender: '>=200万元', competitive_negotiation: '100-200万元', inquiry: '<=100万元' },
  service: { open_tender: '>=100万元', competitive_negotiation: '50-100万元', inquiry: '<=50万元' },
  engineering: { open_tender: '>=60万元', competitive_negotiation: '30-60万元', inquiry: '<=30万元' },
  // ...
};
```

**离线部署影响**: 目标电脑无法联网，法规更新后只能重新打包代码才能同步。

**修复方案**:
```
Step 1:  数据库层
  → procurement_methods 表新增 amount_threshold 字段（JSON）
  → 例: {"goods": "≥200万", "service": "≥100万", "engineering": "≥60万", ...}

Step 2:  法规导入时
  → LLM 自动识别文档中的金额标准
  → 写入 procurement_methods.amount_threshold
  → 不依赖人工配置

Step 3:  后端读取
  → buildKnowledgeContext() 从数据库读取金额阈值
  → 链路生成 Prompt 代入真实金额

Step 4:  前端同步
  → Home.vue methodConditions 从 /api/procurement/matrix 动态读取
  → 管理员可在管理页面编辑各类型的金额阈值
```

**验收标准**: 改变量后重新生成链路，Prompt 中的金额条件与数据库一致。

---

### 问题1 [BUG] category 格式不匹配，链路生成后前端看不到
**影响级别**: ⬛⬛⬛⬛  
**文件**: `backend/src/services/knowledgeContextBuilder.js` 第 147 行 + `frontend/src/views/ProcessFlow.vue` 第 179 行

**问题描述**:  
`knowledgeContextBuilder.js` 写入数据库时 `category = methodObj.id`（例: `"open_tender"`），但 `ProcessFlow.vue` 前端过滤用的是 `category = 'method-' + tabName`（例: `"method-open_tender"`）。两边对不上，链路生成后前端流程图查不到任何节点。

**修复方案**:
```javascript
// knowledgeContextBuilder.js 第 147 行，改为统一格式：
category: 'method-' + methodObj.id,   // 统一加 "method-" 前缀

// 或前端去掉前缀，统一用 "open_tender" 格式
```

**验收标准**: 重新生成一组链路，前端流程图能正确显示。

---

### 问题2 [BUG] SQL 查询逻辑错误，tab 切换无效
**影响级别**: ⬛⬛⬛  
**文件**: `backend/src/routes/processes.js` 第 13-35 行

**问题描述**:  
当用户切换公开招标/竞争性谈判等 tab 时，SQL 查询的 method/type 过滤逻辑混乱，查询结果不符合预期。

**修复方案**:
```javascript
// 重写为清晰的两步查询
async (req, res) => {
  const { type, method } = req.query;
  const pool = await getPool();

  let sql = `SELECT * FROM process_nodes WHERE 1=1`;
  const params = [];

  // 优先按 method 过滤（category 字段）
  if (method) {
    sql += ` AND category = ?`;
    params.push(method);  // 已知 category 格式为 "method-open_tender"
  }

  // 再按 type 过滤（applicable_types JSON 数组）
  if (type) {
    sql += ` AND applicable_types LIKE ?`;
    params.push(`%${type}%`);
  }

  sql += ` ORDER BY sort_order`;
  const [rows] = await pool.execute(sql, params);
  res.json({ success: true, data: rows });
}
```

**验收标准**: 5个tab切换，每个tab返回不同的节点列表。

---

### 问题3 [BUG] 链路生成无进度反馈，用户以为卡死
**影响级别**: ⬛⬛⬛  
**文件**: `backend/src/routes/knowledge.js` 第 183 行

**问题描述**:  
法规导入后点击"生成链路"，后台可能运行 5-10 分钟（16组×LLM调用），但前端立即收到"开始生成"就结束了，用户完全不知道进度，可能刷新页面导致中断。

**修复方案**:
```
Step 1: import_tasks 表增加进度字段
  → flow_generation_status: 'idle' | 'running' | 'done' | 'error'
  → flow_generation_progress: 0-100
  → flow_generation_current: '物资采购×公开招标'

Step 2: autoGenerateAllFlows 每组完成后更新
  await pool.execute(
    `UPDATE import_tasks SET flow_generation_progress=?, flow_generation_current=? WHERE id=?`,
    [pct, `${t.name}×${m.name}`, taskId]
  );

Step 3: 前端 3 秒轮询 /api/import/:id/status
  → 显示进度条 + 当前正在生成的组合名称
  → 完成后弹出成功提示

Step 4: 参考 DESIGN.md v3.3
  → "进度通过轮询 /api/import/:id/status 获取"
```

**验收标准**: 点生成链路后，前端实时显示"正在生成 物资采购×公开招标... (3/16)"。

---

## 三、P1 核心功能缺陷

### 问题4 [离线] LLM 不可用时系统完全降级
**文件**: `ragService.js`、`situationScorer.js`

**问题描述**:  
`LLM_ENABLED=false` 时，情形相似度退化为关键词匹配（score<0.2 直接跳过），导致大部分法规被过滤，链路生成 Prompt 没有参考内容，智能问答全是套话。

**离线部署影响**: 目标电脑 Ollama 可能未启动或模型未安装，系统表现为"导入成功但链路生成是空的、智能问答全是废话"。

**修复方案**:
```
方案A: 启动自检
  → 服务启动时检测 Ollama 连接
  → Admin.vue LLM 配置 tab 增加连接状态指示（🟢在线/🔴离线）
  → 离线时弹出明确提示

方案B: 规则引擎降级（不依赖 LLM）
  → 预置关键词权重表：
    - goods: ["物资","设备","采购","货物"]
    - open_tender: ["招标","公告","投标","评审"]
  → 离线时用关键词匹配替代 LLM 相似度
  → 保证链路生成至少能跑出基础版本

方案C: LLM 调用失败时 fallback 到METHOD_REGULATIONS硬编码内容
  → knowledgeContextBuilder.js 已有一段硬编码的 METHOD_REGULATIONS
  → 扩展这个 fallback 内容，保证离线基本可用
```

**验收标准**: Ollama 离线时，链路生成仍能使用硬编码的 METHOD_REGULATIONS 作为上下文。

---

### 问题5 [BUG] AnimatedFlow 用硬编码假数据
**影响级别**: ⬛⬛⬛  
**文件**: `frontend/src/views/AnimatedFlow.vue` 第 11-91 行

**问题描述**:  
动画演示的 `flowNodesData` 全是手写假数据，跟数据库里的真实流程完全脱节。离线部署后，用户以为看到了实际流程演示，其实只是开发时的演示数据（名称、数量、时长都与真实链路不同）。

**修复方案**:
```javascript
// onMounted 时从 API 加载真实数据
const loadFlowData = async () => {
  const method = selectedCategory.value;  // open_tender / competitive_negotiation 等
  const res = await fetch(`/api/processes/nodes?method=${method}`);
  const data = await res.json();
  if (data.success) {
    // 按 sort_order 排列，渲染为节点数据
    flowNodes.value = data.data.map((node, idx) => ({
      name: node.name,
      dept: node.owner_dept,
      description: node.description,
      duration: node.duration_days,
      // 从 owner_dept 映射 icon
      icon: getDeptIcon(node.owner_dept),
      // 根据 sort_order 计算 x 坐标
      x: 80 + idx * 120,
      y: 250
    }));
  }
};
```

**验收标准**: 动画演示的节点名称、顺序、时长与流程图页面完全一致。

---

### 问题6 [UI] Home.vue 金额标准仍硬编码
**文件**: `frontend/src/views/Home.vue` 第 67-74 行

**问题描述**:  
虽然 v3.4 说首页已改为动态加载，但 `methodConditions` 仍是硬编码对象，法规更新后前端不会同步更新。

**修复方案**:
```javascript
// mounted 时从 /api/procurement/matrix 读取 methods 的 amount 字段
const loadMethodConditions = async () => {
  const res = await fetch('/api/procurement/matrix');
  const data = await res.json();
  if (data.success) {
    const methods = data.data.methods;
    // 按 type 分组填充 methodConditions
    // 例: methodConditions.goods.open_tender = methods中找到的 amount 值
  }
};
```

**注意**: 需先完成问题0（数据库 amount_threshold 字段），才有数据可读。

---

### 问题7 [UI] PolicyQA.vue 法规数量硬编码为 9
**文件**: `frontend/src/views/PolicyQA.vue` 第 156 行

**修复**: 从 `/api/knowledge/stats` 的 `regulations` 字段动态读取。

---

### 问题8 [SEC] 管理密码硬编码
**文件**:
- `frontend/src/router/index.js`: `ADMIN_PASSWORD = '1qaz2wsx'`
- `backend/src/routes/knowledge.js`: `ADMIN_CLEAR_PASSWORD || '1qaz2wsx'`

**修复方案**:
```
前端: 改用后端验证
  → POST /api/settings/check-password
  → 成功存 sessionStorage.setItem('adminAuth', 'true')
  → 失败弹窗提示

后端: 强制要求环境变量
  → 不提供默认值
  → 启动时检查 ADMIN_CLEAR_PASSWORD 是否设置
  → 未设置则拒绝启动并给出提示
```

---

## 四、P2 体验/安全隐患

### 问题9 [ARCH] N×M 矩阵跳转不正交
**现状**: 系统设计为开放式 N×M 矩阵（DESIGN.md v3.3），N（采购类型数）和 M（采购方式数）各自独立扩展，N≠M 均小于10，例如：
- 类型：物资/服务/工程/IT/办公/专属设备...（N个）
- 方式：公开招标/邀请招标/竞争性谈判/询价采购/单一来源...（M个）

**现象**: 用户选"物资采购 + 100-200万"后跳转到流程图，仍需手动切换 tab 找竞争性谈判，而不是直接展示对应链路。

**根因**: 前端 `goToProcess` 只传了 `category`（method代码）和 `type`，没有按 type×method 精确格子跳转。

**修复**:
```javascript
// Home.vue goToProcess
const goToProcess = (methodCategory) => {
  router.push(`/process?category=${methodCategory}&type=${selectedType.value}`);
};

// ProcessFlow.vue onMounted
// 同时接收 type 和 category 两个参数
// 后端按 type×method 精确过滤，返回对应格子数据
// 前端不再需要 tab 切换，直接展示精确格子
```

**验收标准**: 选"某类型 + 某金额区间"后，直接显示对应的 type×method 链路，无需二次选择。

---

### 问题10 [离线] 缺少 Ollama 离线部署文档
**问题**: 目标电脑无网，运维人员不知道如何：
- 下载并安装 Ollama（离线安装包）
- 预先下载模型文件（qwen2.5 等）
- 安装 embedding 模型（nomic-embed-text）
- 配置开机自启

**修复**: 新建 `docs/OLLAMA_OFFLINE_SETUP.md`，包含：
```
1. Ollama 离线安装包下载地址
2. 模型文件预下载命令（ollama pull qwen2.5:7b）
3. embedding 模型安装（nomic-embed-text）
4. 验证命令（ollama list && curl localhost:11434/api/tags）
5. 开机自启配置（Windows 服务或 Linux systemd）
6. 常见报错排查（模型未找到/内存不足/端口被占用）
```

---

### 问题11 [CODE] 死 import
**文件**: `backend/src/services/flowGenerator.js` 第 5 行

```javascript
import { conflictDetector } from './conflictDetector.js';  // 导入了但从未使用
```

**修复**: 删除无用 import（`conflictDetector` 在 `priority.js` 中有真实使用）。

---

### 问题12 [CODE] 重复注释块
**文件**: `backend/src/routes/knowledge.js` 第 98-102 行

```javascript
// ========== 增强问答，优先使用知识库（RAG），回退到 regulations ==========
// ========== 增强问答，优先使用知识库（RAG），回退到 regulations ==========
```

**修复**: 删除重复行。

---

## 五、P3 代码质量问题

### 问题13 [DB] `applicable_types` JSON LIKE 查询隐患
**表**: `process_nodes.applicable_types`  
**问题**: 存 `["goods","service"]` 但用 `LIKE '%goods%'` 查询，"goods" 会匹配到 "goods_service"。

**修复**: 改用关联表 `process_node_types (node_id, type_id)`。

---

### 问题14 [DB] 缺少流程版本管理
**问题**: 每次重新生成链路直接 DELETE + INSERT，旧链路完全丢失，无法回滚。

**修复**: 增加 `flow_versions (id, node_id, flow_data, version, is_current, created_at)` 表。

---

### 问题15 [离线] Word 导入依赖 Python-docx
**文件**: `wordImportService.js`

**问题**: 需确认目标电脑 Python 环境是否完整，`python-docx` 是否在离线包中。

**现状**: 当前编译服务已改用 Node.js 的 `mammoth`，但 `wordImportService.js` 仍在引用 Python 路径。需清理统一。

---

## 六、OCR 功能恢复方案

### 6.1 现状
**OCR 脚本位置**（旧版离线包，仅供参考）:
```
offline-deploy/2026-03-08_v2.1/backend/scripts/ocr_text.py
offline-deploy/2026-03-08_v2.1_python310/backend/scripts/ocr_text.py
```

**当前代码库状态**: `ocr_text.py` 已从代码库中移除，但 `knowledge.js` 中仍有调用引用（旧代码未清理）。

**OCR 引擎**: `rapidocr_onnxruntime`（完全离线，ONNX 推理）

**支持格式**:
| 格式 | 处理方式 |
|------|---------|
| `.txt/.md` | 直接读取（UTF-8） |
| `.jpg/.png/.bmp/.tiff/.webp` | rapidocr OCR |
| `.pdf` | pdfplumber 文字提取，失败则 OCR |
| `.docx/.doc` | mammoth 转 markdown |

---

### 6.2 OCR 应放置的位置

#### 场景1: 增量法规上传（零散新法规融入）
**当前服务**: `incrementalRegulationService.js`

**问题**: 传扫描件 PDF 或图片时，LLM 读不到文字，直接失效。

**修复方案**:
```
上传文件（PDF扫描件/图片）
    ↓
incrementalRegulationService.processIncrementalRegulation()
    ↓
Step 1: detectFileType()  判断是否需要 OCR
    ↓
Step 2: ocrService.extractText()  调用 python ocr_text.py
    ↓
Step 3: LLM 整篇提取关键信息（类型/金额标准/流程节点）
    ↓
Step 4: 生成 changelog 记录
    ↓
Step 5: 管理员确认
    ↓
Step 6: 入库 knowledge_base
```

**具体改动**:
1. 恢复 `ocr_text.py` 到 `backend/scripts/`
2. 新建 `backend/src/services/ocrService.js`
   ```javascript
   import { spawn } from 'child_process';
   import path from 'path';
   import fs from 'fs';

   export async function extractText(filePath) {
     return new Promise((resolve, reject) => {
       const scriptPath = path.join(process.cwd(), 'scripts', 'ocr_text.py');
       const tempOut = filePath + '.ocr.txt';
       const child = spawn('python', [scriptPath, filePath, tempOut], { shell: true });
       child.on('close', () => {
         fs.readFile(tempOut, 'utf8', (err, data) => {
           try { fs.unlinkSync(tempOut); } catch(e) {}
           if (err) reject(err);
           else resolve(data.toString().trim());
         });
       });
     });
   }
   ```
3. 修改 `incrementalRegulationService.js`:
   ```javascript
   async processIncrementalRegulation(title, filePath, documentId) {
     // Step 1: 提取文字（OCR + fallback）
     let content;
     try {
       content = await ocrService.extractText(filePath);
     } catch (e) {
       // OCR 失败，fallback 到 mammoth
       content = await mammothService.extract(filePath);
     }

     // Step 2: LLM 整篇提取
     const extracted = await this.extractRegulationInfo(title, content);
     // ... 后续不变
   }
   ```

#### 场景2: 知识库文档预览（可选增强）
前端展示法规内容时，如果原文档是图片格式，可以先用 OCR 提取文字再展示（目前非必需）。

---

## 七、离线部署关键检查清单

目标电脑首次部署前，需确认以下各项：

### 基础设施
- [ ] MySQL 8.0+ 已安装并运行
- [ ] Redis 已安装并运行（可选，用于会话存储）
- [ ] Node.js 18+ 已安装
- [ ] Python 3.10+ 已安装（如使用 OCR）

### LLM 配置
- [ ] Ollama 已安装（离线安装包）
- [ ] 对话模型已下载（qwen2.5:7b 等，文件约 5GB）
- [ ] embedding 模型已下载（nomic-embed-text）
- [ ] `.env` 文件已配置：
  ```
  LLM_ENABLED=true
  LLM_API_URL=http://localhost:11434
  LLM_MODEL=qwen2.5:7b
  LLM_EMBED_MODEL=nomic-embed-text
  ```

### 法规数据
- [ ] 核心法规 Word 汇编已上传
- [ ] 一键初始化已完成（链路已生成）
- [ ] 智能问答可正常回答

### OCR（如需处理扫描件）
- [ ] `rapidocr_onnxruntime` 已安装（`pip install rapidocr_onnxruntime`）
- [ ] `pdfplumber` 已安装（`pip install pdfplumber`）
- [ ] `mammoth` 已安装（`pip install mammoth`）
- [ ] `ocr_text.py` 已恢复到 `backend/scripts/`

---

## 八、修复优先级与工时估算

| 阶段 | 问题 | 优先级 | 工时 | 验收标准 |
|------|------|--------|------|---------|
| **第一波** | #1 category格式 | P0 | 15min | 链路生成后前端可见 |
| | #2 SQL查询 | P0 | 30min | 5个tab切换正常 |
| | #3 进度反馈 | P0 | 1h | 显示实时进度条 |
| **第二波** | #0 金额阈值动态化 | P0 | 2h | 改变量后链路Prompt含新金额 |
| | #4 LLM降级fallback | P1 | 1h | Ollama离线时链路仍能生成 |
| | #5 AnimatedFlow真实数据 | P1 | 1h | 动画节点与流程图一致 |
| | #10 Ollama离线文档 | P1 | 1h | 文档包含完整安装步骤 |
| | #6 Home.vue金额动态 | P1 | 30min | 首页金额与数据库一致 |
| **第三波** | #7 PolicyQA动态法规数 | P2 | 15min | 显示真实统计数字 |
| | #8 密码从环境变量 | P1 | 30min | 无密码时拒绝启动 |
| | #9 N×M矩阵精确跳转 | P2 | 2h | type×method精确格子 |
| **收尾** | #11 死import | P3 | 5min | 代码清理 |
| | #12 重复注释 | P3 | 5min | 代码清理 |
| | #13 JSON关联表 | P3 | 2h | 数据量大后仍准确 |
| | #14 版本管理 | P3 | 2h | 可回滚旧链路 |
| | #15 Python依赖清理 | P3 | 30min | 统一用mammoth |
| | #6.2 OCR恢复 | 独立 | 2h | 扫描件可OCR提取 |

**总工时估算**: 约 2 人天

---

*本报告由悟空编制，有疑问随时沟通。*
