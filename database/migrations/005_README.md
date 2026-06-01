# Migration 005: 密码策略增强

## 概述

实现密码复杂度要求和强制修改默认密码功能，提升系统安全性。

## 变更内容

### 1. 数据库变更

**新增字段（users表）：**
- `password_changed_at` (TIMESTAMP) - 密码最后修改时间
- `force_password_change` (BOOLEAN) - 强制修改密码标志

**新增索引：**
- `idx_force_password_change` - 提升查询性能

### 2. 后端变更

**文件：`backend/src/utils/security.js`**
- 新增 `validatePassword(password, username)` - 密码复杂度验证
- 新增 `calculatePasswordStrength(password)` - 密码强度计算

**文件：`backend/src/routes/auth.js`**
- 修改 `/auth/login` - 返回 `requirePasswordChange` 标志
- 新增 `POST /auth/change-password` - 用户修改密码（需要旧密码）
- 新增 `POST /auth/reset-password` - 管理员重置密码（不需要旧密码）

### 3. 前端变更

**新增组件：`frontend/src/components/ChangePassword.vue`**
- 密码修改对话框
- 实时密码强度指示器
- 密码复杂度要求提示

**修改文件：`frontend/src/views/Login.vue`**
- 检测 `requirePasswordChange` 标志
- 强制修改密码流程

**修改文件：`frontend/src/views/Admin.vue`**
- 页面头部添加"修改密码"按钮
- 集成 ChangePassword 组件

**修改文件：`frontend/src/api/index.js`**
- 新增 `changePassword(oldPassword, newPassword)` API
- 新增 `resetPassword(targetUserId, newPassword, forceChange)` API

## 密码策略规则

### 基本要求（强制）
1. 最小长度：8位
2. 必须包含：数字 + 字母
3. 不能与用户名相同
4. 不能与旧密码相同

### 强度等级
- **弱**：只有数字或字母
- **中**：数字 + 字母
- **强**：数字 + 字母 + 特殊字符，且长度 ≥ 12位

## 执行迁移

### Windows

```bash
cd database/migrations
005_test_migration.bat
```

### Linux/Mac

```bash
cd database/migrations
mysql -u root -p policy_guide < 005_password_policy.sql
```

### 手动执行

```bash
mysql -u root -p
use policy_guide;
source 005_password_policy.sql;
```

## 回滚迁移

```bash
mysql -u root -p policy_guide < 005_rollback.sql
```

## 验证清单

### 数据库验证

```sql
-- 检查字段是否添加成功
DESCRIBE users;

-- 检查索引是否创建成功
SHOW INDEX FROM users WHERE Key_name='idx_force_password_change';

-- 检查默认admin是否标记为需要修改密码
SELECT username, force_password_change FROM users WHERE username='admin';
```

### 功能验证

#### 1. 密码复杂度验证
- [ ] 输入少于8位密码被拒绝
- [ ] 只有数字的密码被拒绝
- [ ] 只有字母的密码被拒绝
- [ ] 密码与用户名相同被拒绝
- [ ] 符合要求的密码可以通过

#### 2. 密码强度指示器
- [ ] 弱密码显示红色"弱"
- [ ] 中等密码显示橙色"中"
- [ ] 强密码显示绿色"强"
- [ ] 强度条颜色正确变化

#### 3. 强制修改密码流程
- [ ] 首次登录admin账户弹出修改密码对话框
- [ ] 对话框不能关闭（无关闭按钮）
- [ ] 修改密码后可以正常进入系统
- [ ] 再次登录不再强制修改密码

#### 4. 用户修改密码
- [ ] 管理页面显示"修改密码"按钮
- [ ] 点击按钮弹出修改密码对话框
- [ ] 需要输入旧密码
- [ ] 旧密码错误时提示错误
- [ ] 新密码不符合要求时提示错误
- [ ] 新密码与旧密码相同时提示错误
- [ ] 修改成功后提示成功

#### 5. 管理员重置密码（可选功能）
- [ ] 管理员可以重置其他用户密码
- [ ] 不需要输入旧密码
- [ ] 可选择是否强制用户下次登录修改密码

## API 接口文档

### POST /auth/change-password

用户修改自己的密码（需要旧密码验证）

**请求头：**
```
Authorization: Bearer <token>
```

**请求体：**
```json
{
  "oldPassword": "旧密码",
  "newPassword": "新密码"
}
```

**响应：**
```json
{
  "success": true,
  "message": "密码修改成功"
}
```

**错误响应：**
```json
{
  "success": false,
  "error": "旧密码错误" | "密码长度至少为8位" | "密码必须同时包含数字和字母" | "新密码不能与旧密码相同"
}
```

### POST /auth/reset-password

管理员重置用户密码（不需要旧密码）

**请求头：**
```
Authorization: Bearer <admin_token>
```

**请求体：**
```json
{
  "targetUserId": "目标用户ID",
  "newPassword": "新密码",
  "forceChange": false
}
```

**响应：**
```json
{
  "success": true,
  "message": "密码重置成功"
}
```

**错误响应：**
```json
{
  "success": false,
  "error": "权限不足，只有管理员可以重置密码" | "目标用户不存在" | "密码复杂度不符合要求"
}
```

### GET /auth/login (修改)

登录接口现在返回 `requirePasswordChange` 标志

**响应：**
```json
{
  "success": true,
  "data": {
    "token": "jwt_token",
    "user": {
      "id": "user_id",
      "username": "admin",
      "role": "admin"
    },
    "requirePasswordChange": true
  }
}
```

## 安全考虑

1. **密码加密**：使用 bcrypt 加密存储，成本因子为 10
2. **密码验证**：前后端双重验证，防止绕过
3. **审计日志**：密码修改操作记录到审计日志
4. **会话管理**：修改密码后不强制退出，保持当前会话
5. **防暴力破解**：建议配合 rate limiting 中间件使用

## 注意事项

1. **默认密码**：迁移脚本中的默认密码哈希需要根据实际情况修改
2. **现有用户**：现有用户的 `password_changed_at` 会设置为账户创建时间
3. **强制修改**：只有 admin 账户会被标记为需要强制修改密码
4. **向后兼容**：新增字段允许 NULL，不影响现有功能

## 后续优化建议

1. 添加密码历史记录，防止重复使用最近的密码
2. 添加密码过期策略（如90天强制修改）
3. 添加密码重试次数限制
4. 添加密码找回功能（邮箱验证）
5. 支持多因素认证（MFA）

## 相关文件

- `database/migrations/005_password_policy.sql` - 迁移脚本
- `database/migrations/005_rollback.sql` - 回滚脚本
- `database/migrations/005_test_migration.bat` - 测试脚本
- `backend/src/utils/security.js` - 密码验证工具
- `backend/src/routes/auth.js` - 认证路由
- `frontend/src/components/ChangePassword.vue` - 密码修改组件
- `frontend/src/views/Login.vue` - 登录页面
- `frontend/src/views/Admin.vue` - 管理页面
- `frontend/src/api/index.js` - API 接口

## 版本信息

- 迁移版本：005
- 创建日期：2026-05-07
- 作者：Claude Code
- 系统版本：v3.9+
