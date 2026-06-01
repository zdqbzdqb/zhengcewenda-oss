# 采购指令系统 QA 测试方案

> 生成时间: 2026-03-27  
> 前端: http://localhost:5175  
> 后端: http://localhost:3001  
> 测试工具: ProofShot + agent-browser

---

## 测试环境准备

```bash
# 终端1：启动后端
cd D:\workplace\policy-guide-system\backend
npm run dev

# 终端2：启动前端
cd D:\workplace\policy-guide-system\frontend
npm run dev

# 终端3：运行 ProofShot 测试（同时开3个并行）
proofshot start --run "cd D:\workplace\policy-guide-system\frontend && npm run dev" --port 5175
```

---

## QA Agent-1：核心用户流程（16个检查点）

### S1-1 首页加载
```bash
proofshot exec open http://localhost:5175
proofshot exec snapshot -i
proofshot exec screenshot ./proofshot-artifacts/s1-1-homepage.png
```
**期望**: 页面显示"采购指令指导系统"，有采购类型选择卡片

### S1-2 选择采购类型
```bash
proofshot exec click @e10  # 点击"物资采购"类型卡片
proofshot exec wait 1000
proofshot exec screenshot ./proofshot-artifacts/s1-2-type-selected.png
```
**期望**: 选中状态高亮，展开金额区间卡片

### S1-3 金额卡片展示
```bash
proofshot exec screenshot ./proofshot-artifacts/s1-3-budget-cards.png
```
**期望**: 显示5种采购方式的金额区间（≥200万/100-200万/≤100万等）

### S1-4 点击金额卡片进入流程图
```bash
proofshot exec click @e12  # 第一个金额卡片（公开招标）
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s1-4-process-flow.png
```
**期望**: URL变为 `/process?category=open_tender&type=goods`，流程图有节点

### S1-5 流程图节点点击
```bash
proofshot exec snapshot -i
proofshot exec click @e20  # 第一个节点
proofshot exec wait 500
proofshot exec screenshot ./proofshot-artifacts/s1-5-node-detail.png
```
**期望**: 右侧显示节点详情面板（名称、描述、负责部门）

### S1-6 Tab切换（竞争性谈判）
```bash
proofshot exec click @e30  # 竞争性谈判tab
proofshot exec wait 1000
proofshot exec screenshot ./proofshot-artifacts/s1-6-tab-switch.png
```
**期望**: 节点列表变化，显示竞争性谈判的流程节点

### S1-7 返回首页重新选择
```bash
proofshot exec open http://localhost:5175
proofshot exec click @e15  # 选择"服务采购"
proofshot exec wait 500
proofshot exec screenshot ./proofshot-artifacts/s1-7-service-type.png
```

### S1-8 服务采购→竞争性谈判
```bash
proofshot exec click @e40  # 竞争性谈判卡片
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s1-8-service-competitive.png
```
**期望**: URL带 `type=service&category=competitive_negotiation`

### S1-9 动画演示页
```bash
proofshot exec open http://localhost:5175/animated-flow
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s1-9-animated-flow.png
```
**期望**: 有小人移动动画和流程节点

### S1-10 知识库页面
```bash
proofshot exec open http://localhost:5175/knowledge
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s1-10-knowledge.png
```
**期望**: 显示内部制度文档列表

---

## QA Agent-2：API 链路测试（10个检查点）

### S2-1 首页API响应
```bash
curl -s http://localhost:3001/api/procurement/matrix | python -m json.tool
```
**期望**: 返回 types + methods 数据，methods 含 amount_threshold 字段

### S2-2 流程节点API
```bash
curl -s "http://localhost:3001/api/processes/nodes?method=open_tender&type=goods" | python -m json.tool | head -30
```
**期望**: 返回 goods+open_tender 对应的节点列表（is_current=1）

### S2-3 智能问答API
```bash
curl -s -X POST http://localhost:3001/api/knowledge/qa/ask-enhanced \
  -H "Content-Type: application/json" \
  -d '{"question":"公开招标的流程是什么？"}' | python -m json.tool | head -20
```
**期望**: 返回结构化的问答结果

### S2-4 知识库统计API
```bash
curl -s http://localhost:3001/api/knowledge/stats | python -m json.tool
```
**期望**: 返回 {regulations: N, knowledgeBase: M, processNodes: K}

### S2-5 路由不存在返回404
```bash
curl -s http://localhost:3001/api/nonexistent
```
**期望**: {"success": false, "error": "Not Found"}

### S2-6 链路生成API存在
```bash
curl -s http://localhost:3001/api/knowledge/generate-flows-from-kb \
  -X POST -H "Content-Type: application/json" -d '{}' | python -m json.tool
```
**期望**: 返回任务ID或进度信息

---

## QA Agent-3：边界与异常测试（8个检查点）

### S3-1 空采购类型直接访问流程图
```bash
proofshot exec open http://localhost:5175/process
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s3-1-empty-process.png
```
**期望**: 显示空状态引导

### S3-2 路由到不存在的页面
```bash
proofshot exec open http://localhost:5175/nonexistent-page
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s3-2-404.png
```
**期望**: 显示404页面或不崩溃

### S3-3 流程图放大缩小
```bash
proofshot exec open http://localhost:5175/process?category=open_tender&type=goods
proofshot exec wait 2000
proofshot exec click @e50  # 放大按钮
proofshot exec wait 500
proofshot exec screenshot ./proofshot-artifacts/s3-3-zoom-in.png
proofshot exec click @e51  # 缩小按钮
proofshot exec wait 500
proofshot exec screenshot ./proofshot-artifacts/s3-3-zoom-out.png
```

### S3-4 快速切换Tab
```bash
proofshot exec open http://localhost:5175/process?category=open_tender&type=goods
proofshot exec wait 2000
proofshot exec click @e30  # 公开招标
proofshot exec wait 300
proofshot exec click @e31  # 竞争性谈判
proofshot exec wait 300
proofshot exec click @e32  # 询价采购
proofshot exec wait 300
proofshot exec screenshot ./proofshot-artifacts/s3-4-fast-switch.png
```

### S3-5 管理后台入口
```bash
proofshot exec open http://localhost:5175/admin
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s3-5-admin.png
```
**期望**: 显示管理员登录框

### S3-6 法规汇编页
```bash
proofshot exec open http://localhost:5175/compilations
proofshot exec wait 2000
proofshot exec screenshot ./proofshot-artifacts/s3-6-compilations.png
```

---

## 成功标准

| 场景 | 通过条件 |
|------|---------|
| 首页加载 | 显示标题+类型卡片 |
| 金额阈值显示 | 卡片显示真实金额（非硬编码fallback提示） |
| 流程图显示 | 有节点+连线+可点击 |
| category格式 | Tab切换返回不同节点（说明category带前缀生效） |
| Tab精确跳转 | URL带type+category参数，流程图直接显示对应格子 |
| 链路版本 | 多次生成后旧链路被标记为历史（is_current=0） |
| API字段 | matrix接口返回amount_threshold |
| OCR恢复 | 扫描件上传能提取文字 |
| 进度反馈 | 生成链路时显示百分比进度 |
| 动画演示 | 显示非假数据 |
| 404处理 | 不崩溃，显示友好提示 |

---

## 执行脚本位置

- 测试脚本: `D:\workplace\policy-guide-system\scripts\proofshot-qa.ps1`
- 报告输出: `D:\workplace\policy-guide-system\proofshot-artifacts\`
