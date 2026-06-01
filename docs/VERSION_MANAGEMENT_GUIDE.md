# 法规版本管理功能使用指南

## 功能概述

法规版本管理功能支持法规的生命周期管理，包括：
- 版本号管理（自动递增）
- 修订历史追踪
- 状态管理（生效中/已修订/已废止）
- 版本关联关系
- BM25检索只检索生效中的法规

## 安装步骤

### 1. 执行数据库迁移

```bash
# 进入项目根目录
cd d:\workplace\zhengcewenda

# 执行迁移脚本
mysql -u root -p policy_guide < database/migrations/002_regulation_versioning.sql
```

### 2. 验证迁移

```bash
# 运行测试脚本
cd backend
node scripts/test_version_migration.mjs
```

如果看到 "✅ 迁移测试通过！版本管理功能已就绪。" 说明迁移成功。

### 3. 重启后端服务

```bash
cd backend
npm start
```

## 使用说明

### 1. 查看法规状态

在知识库页面，法规标题旁会显示状态标签：
- 🟢 **生效中** (active) - 当前有效的法规版本
- 🟡 **已修订** (revised) - 已被新版本替代
- 🔴 **已废止** (abolished) - 已废止的法规

### 2. 创建修订版本

**操作步骤：**
1. 在知识库页面选择一个生效中的法规
2. 点击右侧"创建修订版本"按钮
3. 填写生效日期和修订说明
4. 确认创建

**效果：**
- 旧版本状态变为"已修订"
- 创建新版本，版本号自动递增（如 1.0 → 2.0）
- 新版本状态为"生效中"
- 如果有条款，条款也会被复制到新版本
- BM25索引自动刷新

**示例：**
```
原版本：《政府采购法》v1.0 (生效中)
↓ 创建修订版本
新版本：《政府采购法》v2.0 (生效中)
原版本：《政府采购法》v1.0 (已修订) ← 被 v2.0 替代
```

### 3. 查看版本历史

**操作步骤：**
1. 选择任意法规
2. 点击"查看版本历史"按钮
3. 时间线视图显示所有版本

**显示内容：**
- 版本号
- 状态
- 生效日期
- 修订说明
- 可点击查看每个版本的详细内容

### 4. 废止法规

**操作步骤：**
1. 选择一个生效中的法规
2. 点击"废止法规"按钮
3. 输入废止原因
4. 确认废止

**效果：**
- 法规状态变为"已废止"
- 所有关联条款也标记为废止
- 该法规不再出现在BM25检索结果中
- 记录废止原因到变更日志

### 5. 恢复生效

**操作步骤：**
1. 选择一个已废止的法规
2. 点击"恢复生效"按钮
3. 确认恢复

**效果：**
- 法规状态变为"生效中"
- 所有关联条款也恢复为生效
- 该法规重新出现在BM25检索结果中

## API 接口

### 1. 创建修订版本

```http
POST /api/knowledge/regulations/:id/revise
Authorization: Bearer <token>
Content-Type: application/json

{
  "effective_date": "2026-05-07",
  "revision_notes": "修订第3条、第5条内容"
}
```

**响应：**
```json
{
  "success": true,
  "message": "修订版本创建成功",
  "data": {
    "old_regulation_id": "uuid-1",
    "new_regulation_id": "uuid-2",
    "old_version": "1.0",
    "new_version": "2.0",
    "clauses_copied": 15
  }
}
```

### 2. 查看版本历史

```http
GET /api/knowledge/regulations/:id/history
```

**响应：**
```json
{
  "success": true,
  "data": {
    "versions": [
      {
        "id": "uuid-2",
        "version": "2.0",
        "status": "active",
        "effective_date_v2": "2026-05-07",
        "revision_notes": "修订第3条、第5条内容"
      },
      {
        "id": "uuid-1",
        "version": "1.0",
        "status": "revised",
        "effective_date_v2": "2025-01-01",
        "superseded_by": "uuid-2"
      }
    ],
    "changelog": [...],
    "total": 2
  }
}
```

### 3. 更新法规状态

```http
PUT /api/knowledge/regulations/:id/status
Authorization: Bearer <token>
Content-Type: application/json

{
  "status": "abolished",
  "reason": "已被新法规替代"
}
```

**响应：**
```json
{
  "success": true,
  "message": "法规状态已更新为\"abolished\"",
  "data": {
    "regulation_id": "uuid-1",
    "old_status": "active",
    "new_status": "abolished"
  }
}
```

## 数据库表结构

### regulations 表新增字段

| 字段名 | 类型 | 说明 |
|--------|------|------|
| version | VARCHAR(50) | 版本号，默认 '1.0' |
| status | ENUM | 状态：active/revised/abolished |
| effective_date_v2 | DATE | 生效日期（版本管理） |
| superseded_by | INT | 被哪个版本替代 |
| revision_notes | TEXT | 修订说明 |

### regulation_versions 表

追踪同一法规的不同版本。

| 字段名 | 类型 | 说明 |
|--------|------|------|
| id | INT | 主键 |
| regulation_id | VARCHAR(36) | 法规ID |
| version | VARCHAR(50) | 版本号 |
| status | ENUM | 状态 |
| effective_date | DATE | 生效日期 |
| created_at | TIMESTAMP | 创建时间 |

### regulation_changelog 表

记录所有版本变更历史。

| 字段名 | 类型 | 说明 |
|--------|------|------|
| id | INT | 主键 |
| regulation_id | VARCHAR(36) | 法规ID |
| old_version | VARCHAR(50) | 旧版本号 |
| new_version | VARCHAR(50) | 新版本号 |
| change_type | ENUM | 变更类型：created/revised/abolished/restored |
| change_description | TEXT | 变更说明 |
| changed_by | VARCHAR(36) | 操作人ID |
| changed_at | TIMESTAMP | 变更时间 |

## 注意事项

1. **权限要求**：创建修订版本、废止法规、恢复生效操作仅限管理员（admin角色）

2. **版本号规则**：
   - 初始版本：1.0
   - 修订版本：主版本号+1（1.0 → 2.0 → 3.0）
   - 不支持次版本号递增（如 1.1, 1.2）

3. **状态转换规则**：
   - active → revised：创建修订版本时自动转换
   - active → abolished：手动废止
   - abolished → active：手动恢复
   - revised 状态不可直接恢复为 active

4. **BM25检索**：
   - 只检索 status = 'active' 的法规
   - 废止或已修订的法规不会出现在问答结果中

5. **条款处理**：
   - 创建修订版本时，所有条款（is_clause = TRUE）会被复制
   - 废止法规时，所有条款也会被标记为废止
   - 恢复法规时，所有条款也会恢复

6. **数据兼容性**：
   - 现有法规自动设置为 version='1.0', status='active'
   - 不影响现有功能

## 回滚方法

如需回滚版本管理功能：

```bash
mysql -u root -p policy_guide < database/migrations/002_rollback.sql
```

**警告**：回滚会删除所有版本历史数据，请谨慎操作！

## 常见问题

### Q1: 迁移后现有法规是否受影响？
A: 不受影响。所有现有法规自动设置为版本1.0、生效中状态。

### Q2: 可以修改版本号吗？
A: 不建议手动修改。版本号由系统自动管理，确保一致性。

### Q3: 废止的法规还能查看吗？
A: 可以。在知识库页面仍可查看，但不会出现在问答检索结果中。

### Q4: 如何批量导入带版本的法规？
A: 导入时默认为版本1.0。如需导入多个版本，请先导入基础版本，再使用"创建修订版本"功能。

### Q5: 版本历史会占用多少存储空间？
A: 每个版本都是完整副本。建议定期归档旧版本，或只保留最近3-5个版本。

## 技术支持

如遇问题，请检查：
1. 数据库迁移是否成功执行
2. 后端服务是否重启
3. 浏览器控制台是否有错误
4. 后端日志是否有异常

联系方式：查看项目 README.md
