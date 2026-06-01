# 系统优化实施推进计划

**制定日期：** 2026-05-07  
**执行模式：** 主控者（Claude）+ 子智能体协作  
**目标：** 在不改变离线局域网部署目标的前提下，全面优化系统性能、功能和可维护性

---

## 执行原则

### 1. 任务分派机制
- **主控者职责**：任务分解、Agent调度、成果验收、进度监控、质量把关
- **子Agent职责**：代码实现、单元测试、集成测试、文档编写
- **验收标准**：每个任务必须通过验收清单（Checklist）才能标记完成

### 2. 质量把关流程
```
任务分派 → Agent执行 → 代码审查 → 功能测试 → 文档检查 → 验收通过 → 进入下一任务
         ↑_______________ 不通过则返回修改 _______________↓
```

### 3. 进度跟踪方式
- 使用 TodoWrite 管理总体进度
- 每个 Phase 完成后进行里程碑评审
- 每日同步进度和阻塞项

---

## Phase 1: 基础设施强化（P0优先级）

**目标：** 提升系统稳定性、性能和可维护性  
**预计工期：** 3-4天  
**依赖：** 无

### Task 1.1: 数据库索引优化

**负责Agent：** general-purpose  
**预计时长：** 2小时

**任务描述：**
为高频查询字段添加索引，优化全文检索性能

**输入材料：**
- `database/schema-full.sql`
- `backend/src/services/bm25Retriever.js`（查看查询模式）
- `backend/src/routes/knowledge.js`（查看查询路由）

**实施步骤：**
1. 分析现有查询语句，识别慢查询
2. 创建迁移脚本 `database/migrations/001_add_indexes.sql`
3. 添加以下索引：
   - `idx_regulations_type_level` (regulation_type, internal_level)
   - `idx_regulations_clause` (is_clause, parent_regulation_id)
   - `idx_knowledge_parent` (parent_id)
   - `idx_regulations_fulltext` (content) - ngram全文索引
4. 编写回滚脚本
5. 测试索引效果（EXPLAIN ANALYZE）

**验收清单：**
- [ ] 迁移脚本可成功执行且无错误
- [ ] 回滚脚本已测试
- [ ] 关键查询性能提升 >30%（使用EXPLAIN验证）
- [ ] 索引大小合理（<数据表大小的50%）
- [ ] 更新 `docs/database-schema.md` 文档

**交付物：**
- `database/migrations/001_add_indexes.sql`
- `database/migrations/001_rollback.sql`
- 性能测试报告（Markdown）

---

### Task 1.2: BM25索引事件驱动优化

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
将BM25索引从定时刷新改为事件驱动 + 手动触发

**输入材料：**
- `backend/src/services/bm25Retriever.js`
- `backend/src/routes/import.js`
- `backend/src/routes/knowledge.js`

**实施步骤：**
1. 移除 `setInterval` 定时刷新逻辑
2. 在 `bm25Retriever.js` 中导出 `refreshBM25Index()` 函数
3. 在以下位置调用刷新：
   - 法规导入成功后（`import.js` 的 `/confirm` 路由）
   - 法规删除后（`knowledge.js` 的删除路由）
   - 条款迁移脚本执行后
4. 新增管理接口 `POST /api/admin/refresh-index`（需要admin权限）
5. 添加索引状态查询接口 `GET /api/admin/index-status`
6. 前端Admin页面添加"刷新索引"按钮

**验收清单：**
- [ ] 定时刷新已移除，无内存泄漏
- [ ] 导入法规后索引立即可用（<5秒）
- [ ] 手动刷新接口正常工作
- [ ] 索引状态接口返回：文档数、最后更新时间、索引大小
- [ ] 前端按钮功能正常，有加载状态和成功提示
- [ ] 更新 CLAUDE.md 中的相关说明

**交付物：**
- 修改后的 `bm25Retriever.js`
- 修改后的 `import.js`, `knowledge.js`
- 新增路由 `/api/admin/refresh-index`, `/api/admin/index-status`
- 前端 `Admin.vue` 修改

---

### Task 1.3: 健康检查端点实现

**负责Agent：** general-purpose  
**预计时长：** 2小时

**任务描述：**
实现全面的系统健康检查接口，用于运维监控

**输入材料：**
- `backend/src/index.js`
- `backend/src/models/mysqlModel.js`
- `backend/.env.example`

**实施步骤：**
1. 创建 `backend/src/utils/healthCheck.js` 工具模块
2. 实现以下检查函数：
   - `checkDatabase()` - MySQL连接状态
   - `checkOllama()` - Ollama服务可用性（调用 /api/tags）
   - `checkBM25Index()` - 索引状态（文档数、最后更新时间）
   - `checkDiskSpace()` - uploads目录磁盘空间
3. 新增路由 `GET /api/health/full`（无需认证）
4. 返回格式：
   ```json
   {
     "status": "healthy|degraded|unhealthy",
     "timestamp": "2026-05-07T10:30:00Z",
     "checks": {
       "database": { "status": "ok", "latency": 5 },
       "ollama": { "status": "ok", "model": "qwen3.6:27b" },
       "bm25Index": { "status": "ok", "documents": 1234 },
       "diskSpace": { "status": "ok", "free": "50GB" }
     }
   }
   ```
5. 编写单元测试

**验收清单：**
- [ ] 所有检查项正常时返回 200 + "healthy"
- [ ] 任一检查失败时返回 503 + "degraded/unhealthy"
- [ ] 响应时间 <2秒
- [ ] Ollama未启动时能正确识别
- [ ] 数据库断开时能正确识别
- [ ] 单元测试覆盖率 >80%

**交付物：**
- `backend/src/utils/healthCheck.js`
- 修改后的 `backend/src/index.js`（新增路由）
- 测试文件 `backend/tests/healthCheck.test.js`

---

### Task 1.4: 备份恢复脚本开发

**负责Agent：** general-purpose  
**预计时长：** 2小时

**任务描述：**
开发Windows批处理脚本，实现一键备份和恢复

**输入材料：**
- `package-distribute/` 目录结构
- `backend/.env.example`
- `database/schema-full.sql`

**实施步骤：**
1. 创建 `package-distribute/05-backup.bat`：
   - 读取 `.env` 中的数据库配置
   - 使用 mysqldump 导出数据库（带时间戳）
   - 压缩 `backend/uploads/` 目录
   - 备份 `backend/.env` 配置文件
   - 生成备份清单文件
2. 创建 `package-distribute/06-restore.bat`：
   - 列出可用备份文件
   - 用户选择备份版本
   - 恢复数据库
   - 恢复 uploads 目录
   - 恢复 .env 配置
3. 添加错误处理和日志记录
4. 编写使用文档

**验收清单：**
- [ ] 备份脚本成功生成完整备份包
- [ ] 备份文件命名规范：`backup_YYYYMMDD_HHMMSS.zip`
- [ ] 恢复脚本能正确还原数据
- [ ] 恢复前有二次确认提示
- [ ] 脚本有详细的中文提示信息
- [ ] 错误情况能正确提示（如MySQL未启动）
- [ ] 文档包含使用示例和注意事项

**交付物：**
- `package-distribute/05-backup.bat`
- `package-distribute/06-restore.bat`
- `docs/backup-restore-guide.md`

---

## Phase 1 里程碑验收

**验收会议：** Phase 1 全部任务完成后召开  
**验收内容：**
1. 代码审查：所有代码符合项目规范
2. 功能测试：所有功能正常工作
3. 性能测试：数据库查询性能提升 >30%
4. 文档检查：所有文档完整且准确
5. 集成测试：各模块协同工作无问题

**通过标准：**
- 所有任务验收清单 100% 完成
- 无P0/P1级别bug
- 代码审查无重大问题
- 文档完整度 >90%

**里程碑交付物：**
- Phase 1 完成报告
- 性能对比测试报告
- 更新后的 CLAUDE.md

---

## Phase 2: 核心功能增强（P1优先级）

**目标：** 增强系统核心业务能力  
**预计工期：** 4-5天  
**依赖：** Phase 1 完成

### Task 2.1: 法规版本管理

**负责Agent：** general-purpose  
**预计时长：** 4小时

**任务描述：**
实现法规的版本控制、修订历史和状态管理

**输入材料：**
- `database/schema-full.sql`
- `backend/src/routes/knowledge.js`
- `frontend/src/views/Knowledge.vue`

**实施步骤：**
1. 数据库迁移：
   ```sql
   ALTER TABLE regulations ADD COLUMN version VARCHAR(50) DEFAULT '1.0';
   ALTER TABLE regulations ADD COLUMN status ENUM('active', 'revised', 'abolished') DEFAULT 'active';
   ALTER TABLE regulations ADD COLUMN effective_date DATE;
   ALTER TABLE regulations ADD COLUMN superseded_by INT;
   ALTER TABLE regulations ADD COLUMN revision_notes TEXT;
   ```
2. 后端接口开发：
   - `POST /api/knowledge/regulations/:id/revise` - 创建修订版本
   - `GET /api/knowledge/regulations/:id/history` - 查看版本历史
   - `PUT /api/knowledge/regulations/:id/status` - 更新状态（废止）
3. 前端功能：
   - 法规列表显示状态标签（生效中/已修订/已废止）
   - 法规详情页显示版本信息和修订历史
   - 添加"创建修订版本"按钮（仅admin）
4. 业务逻辑：
   - 创建修订版本时，旧版本状态自动改为 'revised'
   - 废止法规时，相关条款也标记为废止
   - BM25检索默认只检索 status='active' 的法规

**验收清单：**
- [ ] 数据库迁移脚本可成功执行
- [ ] 创建修订版本功能正常，旧版本正确关联
- [ ] 版本历史显示完整（时间线视图）
- [ ] 废止法规后不再出现在检索结果中
- [ ] 前端状态标签显示正确（颜色区分）
- [ ] 已有数据兼容性测试通过
- [ ] 单元测试覆盖率 >80%

**交付物：**
- `database/migrations/002_regulation_versioning.sql`
- 修改后的 `backend/src/routes/knowledge.js`
- 修改后的 `frontend/src/views/Knowledge.vue`
- 测试文件

---

### Task 2.2: 问答历史记录

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
记录用户问答历史，用于分析和优化

**输入材料：**
- `backend/src/services/lawQAAgent.js`
- `frontend/src/views/PolicyQA.vue`

**实施步骤：**
1. 创建数据表：
   ```sql
   CREATE TABLE qa_history (
     id INT PRIMARY KEY AUTO_INCREMENT,
     question TEXT NOT NULL,
     answer TEXT,
     sources JSON,
     agent_type VARCHAR(50) DEFAULT 'lawQAAgent',
     user_id INT,
     session_id VARCHAR(100),
     response_time INT COMMENT '响应时间(ms)',
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_created (created_at),
     INDEX idx_user (user_id),
     INDEX idx_session (session_id)
   );
   ```
2. 后端接口：
   - 在 `lawQAAgent.js` 中自动记录每次问答
   - `GET /api/knowledge/qa/history` - 查询历史（分页）
   - `GET /api/knowledge/qa/history/stats` - 统计分析（高频问题、平均响应时间）
   - `DELETE /api/knowledge/qa/history/:id` - 删除记录（admin）
3. 前端功能：
   - PolicyQA页面添加"历史记录"侧边栏
   - 点击历史问题可快速重新提问
   - Admin页面添加"问答统计"标签页
4. 隐私保护：
   - 不记录用户敏感信息
   - 提供清空历史功能

**验收清单：**
- [ ] 每次问答自动记录到数据库
- [ ] 历史记录列表正常显示（分页、搜索）
- [ ] 统计接口返回正确数据（Top 10高频问题）
- [ ] 点击历史问题可重新提问
- [ ] 删除功能正常工作
- [ ] 响应时间记录准确（误差<100ms）
- [ ] 大数据量测试（>10000条记录）性能正常

**交付物：**
- `database/migrations/003_qa_history.sql`
- 修改后的 `lawQAAgent.js`
- 新增路由处理器
- 修改后的 `PolicyQA.vue`, `Admin.vue`

---

### Task 2.3: 操作审计日志

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
记录关键操作的审计日志，用于安全审计

**输入材料：**
- `backend/src/middleware/auth.js`
- `backend/src/routes/*.js`

**实施步骤：**
1. 创建数据表：
   ```sql
   CREATE TABLE audit_logs (
     id INT PRIMARY KEY AUTO_INCREMENT,
     user_id INT,
     username VARCHAR(100),
     action VARCHAR(50) NOT NULL,
     target_type VARCHAR(50),
     target_id INT,
     details JSON,
     ip_address VARCHAR(45),
     user_agent TEXT,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_user (user_id),
     INDEX idx_action (action),
     INDEX idx_created (created_at)
   );
   ```
2. 创建审计中间件 `backend/src/middleware/audit.js`：
   - 记录以下操作：login, logout, import, delete, update_settings, refresh_index
   - 自动提取 IP、User-Agent
3. 应用到关键路由：
   - 登录/登出
   - 法规导入/删除
   - 系统设置修改
   - 索引刷新
4. 后端接口：
   - `GET /api/admin/audit-logs` - 查询日志（分页、筛选）
   - `GET /api/admin/audit-logs/export` - 导出为CSV
5. 前端功能：
   - Admin页面添加"审计日志"标签页
   - 支持按用户、操作类型、时间范围筛选
   - 显示操作详情（JSON格式化）

**验收清单：**
- [ ] 所有关键操作都有日志记录
- [ ] 日志包含完整信息（用户、时间、IP、操作详情）
- [ ] 日志查询接口性能良好（<500ms）
- [ ] 前端筛选功能正常工作
- [ ] 导出CSV功能正常
- [ ] 日志不可被普通用户篡改
- [ ] 大数据量测试（>50000条）性能正常

**交付物：**
- `database/migrations/004_audit_logs.sql`
- `backend/src/middleware/audit.js`
- 修改后的路由文件（应用审计中间件）
- 修改后的 `Admin.vue`

---

### Task 2.4: 密码策略增强

**负责Agent：** general-purpose  
**预计时长：** 2小时

**任务描述：**
实现密码复杂度要求和强制修改默认密码

**输入材料：**
- `backend/src/routes/auth.js`
- `backend/src/utils/security.js`
- `frontend/src/views/Login.vue`

**实施步骤：**
1. 数据库迁移：
   ```sql
   ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMP;
   ALTER TABLE users ADD COLUMN force_password_change BOOLEAN DEFAULT FALSE;
   UPDATE users SET force_password_change = TRUE WHERE username = 'admin';
   ```
2. 密码验证规则（`security.js`）：
   - 最小长度8位
   - 必须包含数字和字母
   - 可选：包含特殊字符
   - 不能与用户名相同
3. 后端接口：
   - `POST /api/auth/change-password` - 修改密码
   - `POST /api/auth/reset-password` - 重置密码（admin）
4. 前端功能：
   - 首次登录强制修改密码（弹窗）
   - 个人中心添加"修改密码"功能
   - 密码强度实时提示
5. 业务逻辑：
   - 登录时检查 `force_password_change` 标志
   - 修改密码后更新 `password_changed_at`
   - 新密码不能与旧密码相同

**验收清单：**
- [ ] 密码复杂度验证正常工作
- [ ] 弱密码被拒绝（有明确提示）
- [ ] 首次登录强制修改密码流程正常
- [ ] 修改密码功能正常（需要输入旧密码）
- [ ] 密码强度指示器显示正确
- [ ] admin重置其他用户密码功能正常
- [ ] 密码加密存储（bcrypt）

**交付物：**
- `database/migrations/005_password_policy.sql`
- 修改后的 `auth.js`, `security.js`
- 修改后的 `Login.vue`
- 新增 `ChangePassword.vue` 组件

---

## Phase 2 里程碑验收

**验收标准：**
- 所有任务验收清单 100% 完成
- 法规版本管理功能完整可用
- 问答历史和审计日志正常记录
- 密码策略符合安全要求
- 无P0/P1级别bug

**里程碑交付物：**
- Phase 2 完成报告
- 功能演示视频
- 更新后的用户手册

---

## Phase 3: 用户体验优化（P2优先级）

**目标：** 提升用户交互体验和易用性  
**预计工期：** 4-5天  
**依赖：** Phase 2 完成

### Task 3.1: 智能搜索建议

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
实现搜索框自动补全和智能建议

**输入材料：**
- `backend/src/routes/knowledge.js`
- `frontend/src/views/PolicyQA.vue`
- `qa_history` 表（Task 2.2产出）

**实施步骤：**
1. 后端接口：
   - `GET /api/knowledge/search-suggestions?q=采购&limit=10`
   - 数据源：
     - 法规标题（regulations.title）模糊匹配
     - 历史高频问题（qa_history.question）
     - 预设常见问题列表
   - 排序规则：历史频次 > 标题匹配度 > 预设顺序
2. 前端功能：
   - 使用 Element Plus Autocomplete 组件
   - 输入2个字符后触发建议
   - 防抖处理（300ms）
   - 显示建议来源标签（法规/历史/常见）
   - 键盘导航支持（上下键选择）
3. 性能优化：
   - 建议结果缓存（5分钟）
   - 限制返回数量（最多10条）
4. 预设常见问题：
   - 创建 `backend/data/common-questions.json`
   - 包含20-30个典型问题

**验收清单：**
- [ ] 输入2字符后显示建议（<500ms）
- [ ] 建议结果相关性高（人工评测）
- [ ] 历史高频问题优先显示
- [ ] 键盘导航流畅
- [ ] 点击建议自动填充并提交
- [ ] 无建议时显示友好提示
- [ ] 移动端适配良好

**交付物：**
- 新增路由 `/api/knowledge/search-suggestions`
- `backend/data/common-questions.json`
- 修改后的 `PolicyQA.vue`

---

### Task 3.2: 相关问题推荐

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
在问答结果下方推荐相关问题

**输入材料：**
- `backend/src/services/lawQAAgent.js`
- `qa_history` 表

**实施步骤：**
1. 推荐算法（在 `lawQAAgent.js` 中实现）：
   - 基于当前问题关键词，查找相似历史问题
   - 基于引用的法规，查找相关法规的常见问题
   - 基于问题类型（限额/流程/方式），推荐同类问题
2. 修改 `lawQAAgent.js` 返回格式：
   ```javascript
   {
     answer: "...",
     sources: [...],
     relatedQuestions: [
       { question: "采购限额标准如何调整？", reason: "相关法规" },
       { question: "不同采购方式的适用条件？", reason: "相似问题" }
     ]
   }
   ```
3. 前端显示：
   - 答案下方显示"相关问题"卡片
   - 点击问题直接提问
   - 显示推荐理由标签
4. 推荐质量优化：
   - 去重（不推荐刚问过的问题）
   - 限制数量（3-5个）
   - 多样性（不同类型的问题）

**验收清单：**
- [ ] 每次问答返回3-5个相关问题
- [ ] 推荐问题相关性高（人工评测 >80%）
- [ ] 点击推荐问题功能正常
- [ ] 推荐理由标签显示正确
- [ ] 无相关问题时不显示该区域
- [ ] 推荐算法性能良好（<200ms）

**交付物：**
- 修改后的 `lawQAAgent.js`
- 修改后的 `PolicyQA.vue`
- 推荐算法文档

---

### Task 3.3: 批量导入优化

**负责Agent：** general-purpose  
**预计时长：** 4小时

**任务描述：**
支持ZIP批量上传和Excel批量导入

**输入材料：**
- `backend/src/routes/import.js`
- `frontend/src/views/Admin.vue`

**实施步骤：**
1. ZIP批量上传：
   - 安装依赖：`npm install adm-zip`
   - 支持上传 `.zip` 文件
   - 自动解压并识别内部文件（.pdf, .docx, .txt）
   - 批量处理每个文件
   - 返回处理结果汇总（成功/失败列表）
2. Excel批量导入：
   - 安装依赖：`npm install xlsx`
   - 下载模板：`GET /api/import/template` 返回Excel模板
   - 模板列：文件名、法规名称、分类、级别、生效日期
   - 上传Excel + ZIP（文件包）
   - 根据Excel元数据批量导入
3. 前端功能：
   - Admin页面添加"批量导入"标签页
   - 下载模板按钮
   - 上传区域（支持拖拽）
   - 进度条显示（已处理/总数）
   - 结果汇总表格（成功/失败/原因）
4. 错误处理：
   - 单个文件失败不影响其他文件
   - 详细错误日志
   - 支持重试失败项

**验收清单：**
- [ ] ZIP上传功能正常（最大100MB）
- [ ] 自动解压并识别文件类型
- [ ] Excel模板下载正常
- [ ] Excel批量导入功能正常
- [ ] 进度条实时更新
- [ ] 结果汇总准确（成功/失败统计）
- [ ] 错误信息详细可操作
- [ ] 大批量测试（50个文件）性能正常

**交付物：**
- 修改后的 `import.js`
- Excel模板文件 `backend/templates/import-template.xlsx`
- 修改后的 `Admin.vue`
- 批量导入使用文档

---

### Task 3.4: 导出功能实现

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
支持导出法规和问答历史

**输入材料：**
- `backend/src/routes/knowledge.js`
- `frontend/src/views/Knowledge.vue`, `Admin.vue`

**实施步骤：**
1. 法规导出：
   - `POST /api/knowledge/export-regulations`
   - 支持格式：Word (.docx), PDF, Markdown
   - 支持批量导出（传入ID数组）
   - 使用 `docx` 库生成Word文档
   - 包含：标题、分类、级别、生效日期、正文
2. 问答历史导出：
   - `POST /api/knowledge/export-qa-history`
   - 支持格式：Excel (.xlsx), CSV
   - 支持时间范围筛选
   - 包含：问题、答案、引用法规、时间
3. 前端功能：
   - Knowledge页面：选中法规后显示"导出"按钮
   - Admin问答统计页：添加"导出历史"按钮
   - 导出格式选择器
   - 下载进度提示
4. 性能优化：
   - 大批量导出使用流式处理
   - 限制单次导出数量（最多100条）

**验收清单：**
- [ ] Word导出格式正确（标题、正文、样式）
- [ ] Excel导出格式正确（表头、数据）
- [ ] 批量导出功能正常（10个法规）
- [ ] 时间范围筛选正常工作
- [ ] 下载文件名包含时间戳
- [ ] 大数据量导出不超时（100条 <30秒）
- [ ] 导出文件可正常打开

**交付物：**
- 新增路由 `/api/knowledge/export-*`
- 修改后的 `Knowledge.vue`, `Admin.vue`
- 导出功能使用文档

---

## Phase 3 里程碑验收

**验收标准：**
- 所有任务验收清单 100% 完成
- 搜索建议和相关问题推荐准确性 >80%
- 批量导入和导出功能稳定可用
- 用户体验显著提升（用户测试反馈）
- 无P0/P1级别bug

**里程碑交付物：**
- Phase 3 完成报告
- 用户体验测试报告
- 更新后的用户手册

---

## Phase 4: 高级特性扩展（P3优先级）

**目标：** 实现高级分析和对比功能  
**预计工期：** 4-5天  
**依赖：** Phase 3 完成

### Task 4.1: 法规对比功能

**负责Agent：** general-purpose  
**预计时长：** 4小时

**任务描述：**
实现多个法规的条款级对比分析

**输入材料：**
- `frontend/src/views/Knowledge.vue`
- `backend/src/routes/knowledge.js`

**实施步骤：**
1. 后端接口：
   - `POST /api/knowledge/compare-regulations`
   - 输入：法规ID数组（2-3个）
   - 输出：
     ```javascript
     {
       regulations: [...], // 法规基本信息
       comparison: {
         commonTopics: ["采购限额", "采购方式"], // 共同主题
         differences: [
           {
             topic: "采购限额",
             reg1: { clause: "...", content: "..." },
             reg2: { clause: "...", content: "..." }
           }
         ],
         conflicts: [...] // 冲突条款
       }
     }
     ```
2. 对比算法：
   - 基于条款关键词提取共同主题
   - 使用文本相似度识别对应条款
   - 标注差异点和冲突点
3. 前端功能：
   - Knowledge页面添加"对比"模式
   - 多选法规（2-3个）
   - 对比结果页面：
     - 并排显示法规信息
     - 高亮差异部分
     - 标注冲突条款（红色）
     - 支持导出对比报告
4. 可视化：
   - 使用表格展示条款对比
   - 差异热力图（可选）

**验收清单：**
- [ ] 支持2-3个法规对比
- [ ] 共同主题识别准确（人工评测 >70%）
- [ ] 差异标注清晰可见
- [ ] 冲突检测准确（基于关键词）
- [ ] 对比结果可导出为Word
- [ ] 对比算法性能良好（<5秒）
- [ ] 前端布局清晰易读

**交付物：**
- 新增路由 `/api/knowledge/compare-regulations`
- 新增组件 `CompareRegulations.vue`
- 对比算法文档

---

### Task 4.2: 前端状态管理（Pinia）

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
引入Pinia进行全局状态管理，优化数据流

**输入材料：**
- `frontend/src/main.js`
- `frontend/src/views/*.vue`
- `frontend/src/api/index.js`

**实施步骤：**
1. 安装依赖：`npm install pinia`
2. 创建stores：
   - `stores/user.js` - 用户信息、登录状态
   - `stores/regulations.js` - 法规列表缓存
   - `stores/settings.js` - 系统配置（LLM模型等）
   - `stores/qa.js` - 问答历史、会话状态
3. 迁移现有状态：
   - 将 `localStorage` 中的用户信息迁移到 user store
   - 将 API 调用结果缓存到对应 store
   - 统一错误处理逻辑
4. 优化数据流：
   - 组件从 store 读取数据
   - 减少重复 API 调用
   - 实现乐观更新（删除、更新操作）
5. 持久化：
   - 使用 `pinia-plugin-persistedstate`
   - 持久化 user、settings store

**验收清单：**
- [ ] Pinia正确配置并工作
- [ ] 所有stores正确实现（actions、getters）
- [ ] 用户登录状态持久化
- [ ] 法规列表缓存有效（减少API调用）
- [ ] 乐观更新体验流畅
- [ ] 无状态管理相关bug
- [ ] 代码可维护性提升

**交付物：**
- `frontend/src/stores/*.js`
- 修改后的 `main.js`
- 修改后的各个 Vue 组件
- 状态管理架构文档

---

### Task 4.3: 日志管理系统

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
使用Winston实现结构化日志管理

**输入材料：**
- `backend/src/index.js`
- 所有使用 `console.log` 的文件

**实施步骤：**
1. 安装依赖：`npm install winston winston-daily-rotate-file`
2. 创建日志配置 `backend/src/utils/logger.js`：
   - 日志级别：error, warn, info, debug
   - 日志格式：JSON（包含时间戳、级别、消息、上下文）
   - 日志输出：
     - Console（开发环境）
     - 文件（生产环境）：`logs/app-%DATE%.log`
     - 错误日志单独文件：`logs/error-%DATE%.log`
3. 日志轮转配置：
   - 按天轮转
   - 保留30天
   - 单文件最大20MB
4. 替换所有 `console.log`：
   - `console.log` → `logger.info`
   - `console.error` → `logger.error`
   - `console.warn` → `logger.warn`
5. 关键操作日志：
   - 用户登录/登出
   - API请求（路径、方法、响应时间）
   - 数据库查询错误
   - Ollama调用失败
   - BM25索引刷新

**验收清单：**
- [ ] Winston正确配置并工作
- [ ] 日志文件正确生成和轮转
- [ ] 日志格式统一（JSON）
- [ ] 错误日志单独记录
- [ ] 所有 console.log 已替换
- [ ] 日志级别可通过环境变量控制
- [ ] 日志文件大小和保留期符合配置
- [ ] 性能影响可忽略（<5ms/请求）

**交付物：**
- `backend/src/utils/logger.js`
- 修改后的所有后端文件
- 日志管理文档

---

### Task 4.4: API文档生成（Swagger）

**负责Agent：** general-purpose  
**预计时长：** 3小时

**任务描述：**
使用Swagger自动生成API文档

**输入材料：**
- `backend/src/index.js`
- `backend/src/routes/*.js`

**实施步骤：**
1. 安装依赖：`npm install swagger-jsdoc swagger-ui-express`
2. 创建Swagger配置 `backend/src/config/swagger.js`：
   - API基本信息（标题、版本、描述）
   - 服务器配置
   - 安全方案（JWT）
3. 为所有路由添加JSDoc注释：
   ```javascript
   /**
    * @swagger
    * /api/knowledge/regulations:
    *   get:
    *     summary: 获取法规列表
    *     tags: [Knowledge]
    *     parameters:
    *       - in: query
    *         name: page
    *         schema:
    *           type: integer
    *     responses:
    *       200:
    *         description: 成功
    */
   ```
4. 挂载Swagger UI：
   - 路由：`/api-docs`
   - 访问：`http://localhost:3001/api-docs`
5. 文档内容：
   - 所有API端点
   - 请求参数说明
   - 响应格式示例
   - 错误码说明
   - 认证方式说明

**验收清单：**
- [ ] Swagger UI正常访问
- [ ] 所有API端点已文档化（>90%）
- [ ] 参数说明完整准确
- [ ] 响应示例正确
- [ ] 可在Swagger UI中测试API
- [ ] JWT认证配置正确
- [ ] 文档美观易读

**交付物：**
- `backend/src/config/swagger.js`
- 修改后的所有路由文件（添加JSDoc）
- API文档使用指南

---

## Phase 4 里程碑验收

**验收标准：**
- 所有任务验收清单 100% 完成
- 法规对比功能准确可用
- 前端状态管理优化明显
- 日志系统完整规范
- API文档完整准确
- 无P0/P1级别bug

**里程碑交付物：**
- Phase 4 完成报告
- 完整的API文档
- 系统架构优化报告

---

## 全局监控与质量把关机制

### 1. 每日进度同步

**时间：** 每天工作结束前  
**内容：**
- 当日完成任务清单
- 遇到的阻塞问题
- 明日计划任务
- 风险预警

**格式：**
```markdown
## 进度日报 - 2026-05-XX

### 已完成
- [x] Task 1.1: 数据库索引优化
- [x] Task 1.2: BM25事件驱动优化（50%）

### 阻塞问题
- MySQL全文索引ngram配置需要重启服务

### 明日计划
- [ ] 完成 Task 1.2
- [ ] 开始 Task 1.3

### 风险预警
- 无
```

---

### 2. 代码审查检查点

**触发时机：** 每个Task完成后  
**审查内容：**

#### 代码质量
- [ ] 符合项目代码规范（ES Modules、async/await）
- [ ] 无硬编码（配置项使用环境变量）
- [ ] 错误处理完整（try-catch、错误中间件）
- [ ] 无安全漏洞（SQL注入、XSS、路径穿越）
- [ ] 无性能问题（N+1查询、内存泄漏）

#### 测试覆盖
- [ ] 单元测试覆盖率 >80%
- [ ] 关键路径有集成测试
- [ ] 边界条件已测试
- [ ] 错误场景已测试

#### 文档完整性
- [ ] 代码注释清晰（复杂逻辑）
- [ ] API文档已更新
- [ ] CLAUDE.md已更新（如有架构变更）
- [ ] 用户手册已更新（如有功能变更）

---

### 3. 功能测试检查点

**触发时机：** 每个Task完成后  
**测试内容：**

#### 功能正确性
- [ ] 核心功能正常工作
- [ ] 边界条件处理正确
- [ ] 错误提示友好准确
- [ ] 数据一致性保证

#### 性能测试
- [ ] 响应时间符合要求
- [ ] 大数据量测试通过
- [ ] 并发测试通过（如适用）
- [ ] 内存占用合理

#### 兼容性测试
- [ ] 浏览器兼容（Chrome、Edge、Firefox）
- [ ] 已有数据兼容（迁移脚本测试）
- [ ] 离线环境测试通过

---

### 4. 里程碑评审会议

**触发时机：** 每个Phase完成后  
**参与者：** 主控者 + 项目负责人（用户）  
**评审内容：**

#### 交付物检查
- [ ] 所有任务验收清单100%完成
- [ ] 代码已合并到主分支
- [ ] 文档已更新
- [ ] 测试报告已提交

#### 质量评估
- [ ] Bug统计（P0/P1/P2/P3）
- [ ] 代码审查问题统计
- [ ] 测试覆盖率报告
- [ ] 性能对比报告

#### 用户验收
- [ ] 功能演示通过
- [ ] 用户反馈收集
- [ ] 改进建议记录

#### 决策点
- [ ] 是否进入下一Phase
- [ ] 是否需要返工
- [ ] 优先级是否需要调整

---

### 5. 风险管理机制

#### 风险识别
**每日检查以下风险：**
- 技术风险：依赖库兼容性、性能瓶颈
- 进度风险：任务延期、阻塞问题
- 质量风险：Bug数量、测试覆盖率
- 资源风险：开发环境问题、工具缺失

#### 风险应对
**风险等级：**
- **P0（严重）**：立即停止当前任务，优先解决
- **P1（高）**：当日必须解决
- **P2（中）**：3日内解决
- **P3（低）**：记录跟踪，择机解决

**升级机制：**
- 阻塞问题超过4小时 → 升级为P1
- P1问题超过1天 → 升级为P0
- P0问题无法解决 → 召开紧急会议

---

### 6. 质量度量指标

#### 代码质量指标
- 代码审查通过率：>95%
- 单元测试覆盖率：>80%
- 静态代码分析：0 critical issues

#### 功能质量指标
- 功能测试通过率：100%
- 用户验收通过率：>90%
- Bug密度：<5 bugs/1000 LOC

#### 进度指标
- 任务按时完成率：>85%
- 里程碑按时交付率：>90%
- 返工率：<10%

---

## 执行工具与模板

### Agent调度命令模板

```markdown
## 任务派发

**任务编号：** Task X.Y  
**任务名称：** XXX  
**负责Agent：** general-purpose  
**预计时长：** X小时

**任务目标：**
[简要描述]

**输入材料：**
- 文件1
- 文件2

**实施步骤：**
1. 步骤1
2. 步骤2

**验收清单：**
- [ ] 检查项1
- [ ] 检查项2

**开始执行：**
请按照上述步骤实施，完成后提交以下交付物：
- 交付物1
- 交付物2
```

### 验收报告模板

```markdown
## 任务验收报告

**任务编号：** Task X.Y  
**完成时间：** 2026-05-XX  
**执行Agent：** general-purpose

### 交付物清单
- [x] 文件1 - 已提交
- [x] 文件2 - 已提交

### 验收结果
- [x] 功能测试通过
- [x] 代码审查通过
- [x] 文档完整

### 发现问题
- 无 / [问题描述]

### 审查意见
- 通过 / 需要修改

### 签字
- 主控者：Claude
- 日期：2026-05-XX
```

---

## 附录：快速参考

### 关键文件路径
```
backend/src/
├── index.js              # 主入口
├── routes/               # 路由处理
├── services/             # 业务逻辑
│   └── lawQAAgent.js     # 核心问答引擎
├── middleware/           # 中间件
└── utils/                # 工具函数

frontend/src/
├── views/                # 页面组件
│   ├── PolicyQA.vue      # 问答界面
│   └── Admin.vue         # 管理后台
└── stores/               # Pinia状态管理

database/
├── schema-full.sql       # 完整数据库结构
└── migrations/           # 数据库迁移脚本

docs/
├── implementation-plan.md  # 本文档
├── api-documentation.md    # API文档
└── user-guide.md          # 用户手册
```

### 常用命令
```bash
# 启动开发环境
cd backend && npm run dev
cd frontend && npm run dev

# 运行测试
npm test

# 数据库迁移
mysql -u root -p policy_guide < database/migrations/XXX.sql

# 代码检查
npm run lint

# 构建生产版本
cd frontend && npm run build
```

### 联系方式
- 主控者：Claude (claude.ai/code)
- 项目仓库：d:\workplace\zhengcewenda
- 文档位置：docs/

---

**文档版本：** v1.0  
**最后更新：** 2026-05-07  
**维护者：** Claude (主控者)
