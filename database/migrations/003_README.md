# 问答历史记录功能 - 迁移指南

## 功能概述

本次迁移实现了问答历史记录功能，包括：

- 自动记录每次问答（问题、答案、来源、响应时间）
- 历史记录查询（分页、搜索）
- 高频问题统计（Top 10）
- 响应时间分析（平均、最快、最慢）
- 每日问答量统计（最近7天）
- 历史记录管理（删除单条、批量删除）

## 数据库迁移

### 1. 执行迁移脚本

**Windows:**
```bash
cd database/migrations
003_test_migration.bat
```

**手动执行:**
```bash
mysql -u root -p policy_guide < database/migrations/003_qa_history.sql
```

### 2. 验证迁移

```sql
-- 查看表结构
DESCRIBE qa_history;

-- 查看索引
SHOW INDEX FROM qa_history;

-- 测试插入
INSERT INTO qa_history (question, answer, sources, response_time) 
VALUES ('测试问题', '测试回答', '[]', 1000);

-- 查询测试数据
SELECT * FROM qa_history ORDER BY id DESC LIMIT 1;
```

### 3. 回滚（如需要）

```bash
mysql -u root -p policy_guide < database/migrations/003_rollback.sql
```

## 后端接口

### 新增接口

1. **GET /api/knowledge/qa/history** - 查询历史记录（分页）
   - 参数：`page`, `pageSize`, `search`
   - 返回：历史记录列表、总数

2. **GET /api/knowledge/qa/history/stats** - 统计分析
   - 返回：高频问题、平均响应时间、每日问答量

3. **DELETE /api/knowledge/qa/history/:id** - 删除单条记录

4. **DELETE /api/knowledge/qa/history** - 批量删除
   - 参数：`beforeDate` - 删除指定日期之前的记录

### 自动记录逻辑

问答历史在以下位置自动记录：

- `backend/src/services/lawQAAgent.js` - `answerQA()` 函数
- `backend/src/services/lawQAAgent.js` - `answerQAStream()` 函数

记录失败不会影响问答主流程（静默失败）。

## 前端功能

### PolicyQA.vue - 历史记录抽屉

**新增功能：**
- 右下角浮动按钮（时钟图标）
- 点击打开历史记录抽屉
- 搜索历史问题
- 点击历史问题重新提问
- 分页浏览历史记录

**使用方式：**
1. 在问答页面右下角点击时钟图标
2. 在搜索框输入关键词过滤历史
3. 点击任意历史记录重新提问

### Admin.vue - 问答统计标签页

**新增标签页：**
- 总问答数、平均响应时间、最快响应
- 高频问题 Top 10 表格
- 每日问答量图表（最近7天）

**访问方式：**
1. 登录管理后台
2. 点击"问答统计"标签页

## 测试清单

### 功能测试

- [ ] 提问后自动记录到数据库
- [ ] 历史记录列表正常显示（分页、搜索）
- [ ] 点击历史问题可重新提问
- [ ] 统计接口返回正确数据
- [ ] 删除功能正常工作
- [ ] 响应时间记录准确（误差<100ms）

### 性能测试

- [ ] 插入10000条记录后查询性能正常（<500ms）
- [ ] 搜索功能响应快速（<300ms）
- [ ] 统计查询性能正常（<1s）

### 边界测试

- [ ] 问题/答案超长（>10000字符）正常保存
- [ ] 空答案正常记录
- [ ] 并发问答不丢失记录
- [ ] 数据库连接失败不影响问答

## 数据维护

### 定期清理旧数据

建议每3个月清理一次旧数据：

```sql
-- 删除3个月前的记录
DELETE FROM qa_history WHERE created_at < DATE_SUB(NOW(), INTERVAL 3 MONTH);
```

或使用API：

```javascript
await api.batchDeleteQAHistory('2024-02-01');
```

### 数据备份

```bash
# 备份问答历史表
mysqldump -u root -p policy_guide qa_history > qa_history_backup.sql

# 恢复
mysql -u root -p policy_guide < qa_history_backup.sql
```

## 隐私保护

- 不记录用户敏感信息（IP、设备信息等）
- 答案内容可能包含法规原文，注意数据安全
- 建议定期清理旧数据，避免数据积累过多

## 故障排查

### 问题1：历史记录不显示

**检查：**
```sql
SELECT COUNT(*) FROM qa_history;
```

如果为0，检查：
1. 问答是否正常工作
2. 后端日志是否有错误
3. 数据库连接是否正常

### 问题2：统计数据不准确

**检查：**
```sql
-- 检查数据完整性
SELECT 
  COUNT(*) as total,
  AVG(response_time) as avg_time,
  MIN(response_time) as min_time,
  MAX(response_time) as max_time
FROM qa_history;
```

### 问题3：搜索功能慢

**优化：**
```sql
-- 检查索引是否存在
SHOW INDEX FROM qa_history;

-- 如果缺失，手动添加
ALTER TABLE qa_history ADD FULLTEXT INDEX idx_question (question);
```

## 扩展建议

### 未来可扩展功能

1. **用户维度统计**
   - 添加 `user_id` 字段关联
   - 统计每个用户的问答量

2. **问题分类**
   - 添加 `category` 字段
   - 自动分类问题类型（流程、法规、资料等）

3. **满意度评分**
   - 添加 `rating` 字段
   - 用户对回答进行评分

4. **导出功能**
   - 导出历史记录为Excel
   - 生成问答报告

## 文件清单

### 数据库迁移
- `database/migrations/003_qa_history.sql` - 迁移脚本
- `database/migrations/003_rollback.sql` - 回滚脚本
- `database/migrations/003_test_migration.bat` - 测试脚本

### 后端文件
- `backend/src/services/lawQAAgent.js` - 添加 `saveQAHistory()` 函数
- `backend/src/routes/knowledge.js` - 添加4个新接口

### 前端文件
- `frontend/src/api/index.js` - 添加4个API方法
- `frontend/src/views/PolicyQA.vue` - 添加历史记录抽屉
- `frontend/src/views/Admin.vue` - 添加问答统计标签页

## 版本信息

- 迁移版本：003
- 创建日期：2026-05-07
- 兼容版本：v3.9+
