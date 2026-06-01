# 审计日志功能 (Audit Logs)

## 概述

审计日志功能用于记录系统中所有关键操作，包括用户登录、法规导入/删除、系统设置修改等，用于安全审计和问题追溯。

## 功能特性

### 1. 自动记录
- 登录/登出操作
- 法规导入/删除
- 系统设置修改
- BM25索引刷新
- 用户管理操作

### 2. 详细信息
- 操作用户（用户ID、用户名）
- 操作类型（action）
- 目标对象（target_type、target_id）
- 操作详情（JSON格式，包含请求参数）
- IP地址（支持IPv6）
- 用户代理（User-Agent）
- 操作时间

### 3. 安全特性
- 敏感信息自动过滤（密码、token、密钥等）
- 只有管理员可以查看审计日志
- 日志不可被普通用户篡改
- 支持按多种条件筛选和导出

## 数据库结构

### audit_logs 表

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
  INDEX idx_created (created_at),
  INDEX idx_target (target_type, target_id),
  INDEX idx_username (username)
);
```

### 索引说明

- `idx_user`: 按用户ID查询
- `idx_action`: 按操作类型查询
- `idx_created`: 按时间范围查询
- `idx_target`: 按目标类型和ID查询
- `idx_username`: 按用户名模糊查询

## 安装步骤

### 1. 应用迁移

```bash
# Windows
cd database\migrations
mysql -u root -p policy_guide < 004_audit_logs.sql

# Linux/Mac
cd database/migrations
mysql -u root -p policy_guide < 004_audit_logs.sql
```

### 2. 验证安装

```bash
# 运行测试脚本（Windows）
004_test_audit.bat

# 或手动验证
mysql -u root -p policy_guide -e "DESCRIBE audit_logs;"
mysql -u root -p policy_guide -e "SELECT * FROM audit_logs LIMIT 5;"
```

### 3. 回滚（如需要）

```bash
mysql -u root -p policy_guide < 004_rollback.sql
```

## 使用方法

### 后端 - 应用审计中间件

#### 1. 导入中间件

```javascript
import { auditMiddleware, AUDIT_ACTIONS } from '../middleware/audit.js';
```

#### 2. 应用到路由

```javascript
// 登录
router.post('/login', auditMiddleware(AUDIT_ACTIONS.LOGIN), async (req, res) => {
  // 登录逻辑
});

// 删除法规
router.delete('/documents/:id', 
  auditMiddleware(AUDIT_ACTIONS.DELETE, 'regulation'), 
  async (req, res) => {
    // 删除逻辑
  }
);

// 更新设置
router.post('/llm', 
  auditMiddleware(AUDIT_ACTIONS.UPDATE_SETTINGS, 'llm_config'), 
  async (req, res) => {
    // 更新逻辑
  }
);
```

#### 3. 手动记录（特殊场景）

```javascript
import { manualAudit } from '../middleware/audit.js';

// 在业务逻辑中手动记录
await manualAudit(req, 'custom_action', 'custom_type', targetId, {
  customField: 'value'
});
```

### 前端 - 查看审计日志

#### 1. 访问管理页面

登录后访问：`http://localhost:3001/admin` → "审计日志" 标签页

#### 2. 筛选条件

- **操作类型**: 登录、登出、导入、删除、更新设置等
- **用户名**: 支持模糊搜索
- **时间范围**: 选择开始和结束日期
- **目标类型**: regulation、llm_config、user等

#### 3. 查看详情

点击表格中的"查看详情"按钮，可以看到：
- 完整的操作详情（JSON格式）
- 请求参数（敏感信息已脱敏）
- 用户代理字符串

#### 4. 导出CSV

1. 选择时间范围（必填）
2. 可选：选择操作类型、用户名等筛选条件
3. 点击"导出CSV"按钮
4. 文件自动下载，支持Excel打开

## API 接口

### 1. 查询审计日志

```http
GET /api/admin/audit-logs
Authorization: Bearer <token>

Query Parameters:
- page: 页码（默认1）
- pageSize: 每页数量（默认50）
- action: 操作类型
- username: 用户名（模糊匹配）
- startDate: 开始日期（YYYY-MM-DD）
- endDate: 结束日期（YYYY-MM-DD）
- targetType: 目标类型

Response:
{
  "success": true,
  "data": {
    "list": [...],
    "total": 100,
    "page": 1,
    "pageSize": 50
  }
}
```

### 2. 获取日志详情

```http
GET /api/admin/audit-logs/:id
Authorization: Bearer <token>

Response:
{
  "success": true,
  "data": {
    "id": 1,
    "username": "admin",
    "action": "login",
    "details": { ... },
    ...
  }
}
```

### 3. 导出CSV

```http
GET /api/admin/audit-logs/export/csv
Authorization: Bearer <token>

Query Parameters:
- startDate: 开始日期（必填）
- endDate: 结束日期（必填）
- action: 操作类型（可选）
- username: 用户名（可选）

Response: CSV文件流
```

### 4. 统计信息

```http
GET /api/admin/audit-logs/stats/summary
Authorization: Bearer <token>

Query Parameters:
- days: 统计天数（默认7）

Response:
{
  "success": true,
  "data": {
    "total": 1000,
    "actionStats": [...],
    "userStats": [...],
    "dateStats": [...]
  }
}
```

## 操作类型 (AUDIT_ACTIONS)

| 常量 | 值 | 说明 |
|------|-----|------|
| LOGIN | login | 用户登录 |
| LOGOUT | logout | 用户登出 |
| IMPORT | import | 导入法规 |
| DELETE | delete | 删除法规 |
| UPDATE_SETTINGS | update_settings | 更新系统设置 |
| REFRESH_INDEX | refresh_index | 刷新BM25索引 |
| CREATE_USER | create_user | 创建用户 |
| UPDATE_USER | update_user | 更新用户 |
| DELETE_USER | delete_user | 删除用户 |

## 安全特性

### 1. 敏感信息过滤

以下字段会自动脱敏：
- password
- token
- secret
- apiKey
- api_key

脱敏后显示为：`***REDACTED***`

### 2. 权限控制

- 只有 `role = 'admin'` 的用户可以查看审计日志
- 普通用户访问会返回 403 错误

### 3. IP地址获取

支持代理环境，按优先级获取真实IP：
1. `X-Forwarded-For` 头（取第一个IP）
2. `X-Real-IP` 头
3. 连接的远程地址

### 4. 日志完整性

- 审计日志记录失败不会影响主业务流程
- 使用独立的数据库连接，避免事务冲突
- 异步记录，不阻塞响应

## 性能优化

### 1. 索引优化

- 所有常用查询字段都有索引
- 复合索引 `(target_type, target_id)` 优化目标查询
- 时间索引支持快速范围查询

### 2. 查询优化

- 分页查询，避免一次加载大量数据
- 列表查询不返回 `details` 字段，减少数据传输
- 详情查询才返回完整的 JSON 数据

### 3. 存储优化

- `details` 字段使用 JSON 类型，支持高效查询
- `user_agent` 使用 TEXT 类型，节省空间
- 定期归档历史数据（建议保留3-6个月）

## 测试验证

### 1. 功能测试

```bash
# 1. 登录系统
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"1qaz2wsx"}'

# 2. 查询审计日志
curl http://localhost:3001/api/admin/audit-logs?page=1&pageSize=10 \
  -H "Authorization: Bearer <token>"

# 3. 验证日志记录
mysql -u root -p policy_guide -e "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 5;"
```

### 2. 性能测试

```sql
-- 查询性能测试（应 < 500ms）
EXPLAIN SELECT * FROM audit_logs 
WHERE action = 'login' 
  AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
ORDER BY created_at DESC 
LIMIT 50;

-- 索引使用情况
SHOW INDEX FROM audit_logs;
```

### 3. 大数据量测试

```sql
-- 插入测试数据（10000条）
INSERT INTO audit_logs (username, action, ip_address, created_at)
SELECT 
  CONCAT('user', FLOOR(RAND() * 100)),
  ELT(FLOOR(RAND() * 5) + 1, 'login', 'logout', 'import', 'delete', 'update_settings'),
  CONCAT('192.168.1.', FLOOR(RAND() * 255)),
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND() * 30) DAY)
FROM 
  (SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5) t1,
  (SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5) t2,
  (SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5) t3,
  (SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5) t4;

-- 验证查询性能
SELECT COUNT(*) FROM audit_logs;
SELECT * FROM audit_logs WHERE action = 'login' LIMIT 50;
```

## 常见问题

### Q1: 审计日志记录失败怎么办？

A: 审计日志记录失败不会影响主业务，只会在控制台输出错误日志。检查：
- 数据库连接是否正常
- `audit_logs` 表是否存在
- 数据库用户是否有写入权限

### Q2: 如何清理历史日志？

A: 建议定期归档或删除旧日志：

```sql
-- 删除3个月前的日志
DELETE FROM audit_logs 
WHERE created_at < DATE_SUB(NOW(), INTERVAL 3 MONTH);

-- 或归档到历史表
CREATE TABLE audit_logs_archive LIKE audit_logs;
INSERT INTO audit_logs_archive 
SELECT * FROM audit_logs 
WHERE created_at < DATE_SUB(NOW(), INTERVAL 3 MONTH);
```

### Q3: 如何添加自定义操作类型？

A: 在 `backend/src/middleware/audit.js` 中添加：

```javascript
export const AUDIT_ACTIONS = {
  // ... 现有操作
  CUSTOM_ACTION: 'custom_action'
};
```

然后在路由中使用：

```javascript
router.post('/custom', auditMiddleware(AUDIT_ACTIONS.CUSTOM_ACTION), ...);
```

### Q4: 导出CSV乱码怎么办？

A: CSV文件已添加UTF-8 BOM，Excel应该能正确识别。如果仍有问题：
1. 用记事本打开CSV，另存为UTF-8编码
2. 或使用Excel的"数据" → "从文本/CSV"导入功能

## 维护建议

1. **定期备份**: 审计日志是重要的安全数据，建议每周备份
2. **定期清理**: 保留3-6个月的日志，旧数据归档或删除
3. **监控告警**: 监控异常操作（如大量删除、频繁登录失败）
4. **权限审查**: 定期审查管理员权限，确保只有授权人员可访问

## 版本历史

- **v1.0** (2026-05-07): 初始版本
  - 基础审计日志功能
  - 支持9种操作类型
  - 前端查询和导出界面
  - 敏感信息自动过滤
