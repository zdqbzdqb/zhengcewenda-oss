# 离线部署注意事项总结

## 一、环境差异

### 开发机环境
- 操作系统：Windows（有网络）
- Node.js：可用 npm
- 数据库：MySQL 8.0
- 端口：后端 3001，前端 5173（默认）

### 目标机环境
- 操作系统：Windows 11 家庭版（完全断网）
- Node.js：可用 npm，**无 pnpm**
- 数据库：MySQL（独立安装）
- 端口：后端 3003，前端 5174

---

## 二、数据库相关

### 1. SQL 导出兼容性
- **踩坑**：MySQL 8.0 导出的 SQL 文件包含条件注释（如 `/*!50503 ...*/`），MariaDB 无法识别，导致 #1064 语法错误
- **解决**：使用 Node.js 脚本移除所有 MySQL 条件注释，生成纯净 SQL

### 2. 字符编码
- **踩坑**：PowerShell `Set-Content` 会破坏 UTF-8 编码，导致中文乱码，导入失败
- **解决**：始终使用 Node.js 的 `fs` 模块处理 SQL 文件，或使用 `mysqldump --result-file` 直接导出

### 3. 表结构完整性
- **踩坑**：手写 SQL 容易遗漏表或字段（如 `knowledge_base`、`internal_regulation_levels` 表、`password_hash` 字段）
- **解决**：从开发机数据库完整导出，不要手动编写 SQL

### 4. 数据完整性
- **踩坑**：只导出表结构不导出数据，导致目标机功能缺失
- **解决**：导出时包含完整数据（表结构 + INSERT 语句）

---

## 三、后端相关

### 1. 依赖安装
- 必须在开发机使用 `npm install` 安装所有依赖（目标机无 pnpm）
- 离线包必须包含完整的 `node_modules` 目录

### 2. 环境变量配置
- **必须配置**：`.env` 文件中必须包含 `JWT_SECRET`，否则后端启动报 500 错误
- 端口配置需与目标机实际端口一致（3003）

### 3. ES 模块兼容
- **踩坑**：`__dirname` 在 ES 模块（`"type": "module"`）中未定义
- **解决**：使用 `import.meta.url` 替代：
  ```javascript
  import { fileURLToPath } from 'url';
  import path from 'path';
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  ```

### 4. 文件路径问题
- **踩坑**：上传路径使用了 `path.join(process.cwd(), 'backend', 'uploads')`，部署后工作目录已在 backend 内，导致路径变成 `backend/backend/uploads`
- **解决**：使用 `path.join(__dirname, '../../uploads', 'imports')` 基于文件路径

### 5. 安全修复
- JWT 密钥不能硬编码，必须从环境变量读取
- CORS 需限制来源，不能允许所有域名
- SQL 查询必须使用参数化，禁止字符串拼接
- 错误响应不能泄露堆栈信息
- 文件上传必须验证文件类型白名单

---

## 四、前端相关

### 1. 构建与代理
- **踩坑**：`vite preview` 不支持 proxy 配置，`/api` 请求会走到前端服务器，返回 HTML 而非 JSON
- **解决**：生产环境 API 地址硬编码为后端 URL：
  ```javascript
  const API_BASE = import.meta.env.PROD
    ? 'http://localhost:3003/api'
    : '/api';
  ```

### 2. 端口一致性
- 前端 `.env.production` 中的 API 地址必须与后端实际端口一致
- 前端启动端口（5174）和后端端口（3003）需在配置文件中同步修改

### 3. 跨域请求
- 所有 API 调用必须使用 `apiClient`（axios 实例），它会自动添加认证头
- 直接使用 `fetch` 会缺少 token，导致 401/403 错误

---

## 五、部署包制作

### 1. 必须包含的文件
```
deploy/
├── backend/
│   ├── node_modules/     # 完整依赖
│   ├── src/              # 源代码
│   ├── .env              # 环境配置
│   └── package.json
├── frontend/
│   ├── dist/             # 构建产物
│   └── .env.production   # 生产环境配置
├── database/
│   └── policy_guide_mariadb.sql  # 数据库导入文件
├── start-backend.bat     # 后端启动脚本
├── start-frontend.bat    # 前端启动脚本
└── start-all.bat         # 一键启动脚本
```

### 2. 启动脚本要求
- **不能有中文**（部分 Windows 环境下中文会导致 CMD 解析错误）
- **不能有注释**（bat 文件中注释语法复杂，易出错）

### 3. 变更文件同步
- 每次修改代码后，必须同步更新 `deploy/` 目录下的对应文件
- 前端修改后需重新 `npm run build` 并复制 `dist/` 到 deploy 目录
- 后端修改需复制对应的 `.js` 文件

---

## 六、调试技巧

### 1. 前端启动失败
- 使用 `npm run dev` 而非 `npm run preview` 查看实时日志
- 检查端口是否被占用：`netstat -ano | findstr :5174`

### 2. 后端启动失败
- 检查 `.env` 配置是否完整（特别是 `JWT_SECRET`）
- 检查数据库连接是否正常（用户名、密码、数据库名）
- 查看 CMD 输出日志定位错误

### 3. 数据库导入失败
- 检查 SQL 文件编码是否为 UTF-8
- 使用 XAMPP phpMyAdmin 或命令行导入
- 导入前确保目标数据库已创建

### 4. API 请求失败
- 检查前后端端口配置是否一致
- 浏览器 F12 查看网络请求，确认请求地址是否正确
- 检查 token 是否有效（localStorage 中是否存在）

---

## 七、常见问题速查表

| 问题 | 原因 | 解决方案 |
|------|------|----------|
| SQL #1064 错误 | MySQL 条件注释 | 移除 `/*!...*/` 注释 |
| 中文乱码 | PowerShell 编码破坏 | 使用 Node.js fs 模块 |
| 500 错误 | JWT_SECRET 未配置 | 在 .env 中添加 JWT_SECRET |
| 401/403 错误 | 缺少 token | 使用 apiClient 发起请求 |
| __dirname 未定义 | ES 模块不支持 | 使用 import.meta.url |
| 上传路径重复 | 工作目录问题 | 使用 __dirname 计算路径 |
| 前端返回 HTML | vite preview 无 proxy | 生产环境硬编码 API 地址 |
| 端口占用 | 默认端口冲突 | 修改端口配置 |
| 上移/下移节点膨胀 | loadProcessSteps 未过滤 | 使用前端过滤逻辑 |
| UPDATE 参数 undefined | 未处理缺失字段 | 查询现有数据作为默认值 |

---

## 八、部署流程清单

- [ ] 从开发机导出完整数据库（含结构和数据）
- [ ] 处理 SQL 文件（移除条件注释、确保 UTF-8）
- [ ] 确认 `.env` 配置完整（JWT_SECRET、数据库密码、端口）
- [ ] 前端执行 `npm run build`
- [ ] 复制 `dist/` 到 `deploy/frontend/`
- [ ] 同步后端代码变更到 `deploy/backend/`
- [ ] 复制所有文件到目标机
- [ ] 在目标机导入数据库
- [ ] 启动后端（检查日志无报错）
- [ ] 启动前端（浏览器访问测试）
- [ ] 测试登录、流程页面、增删改功能
- [ ] 测试知识库页面法规分类树展示
- [ ] 测试查看完整法规原文功能

---

## 九、已修复的历史问题清单

| 问题 | 描述 | 修复方案 |
|------|------|----------|
| 前端 build 成功但 preview 返回 HTML | `vite preview` 不支持 proxy | 生产环境 API 地址硬编码 |
| 流程页面上移/下移后显示全部节点 | `loadProcessSteps` 未按采购方式过滤 | 改用前端双重过滤 |
| 上移/下移报错 500 | `updateNodeDetails` 只传 sort_order，其他字段 undefined | 改用 `api.updateProcess` 携带完整数据 |
| 节点卡片操作按钮无提示 | 图标按钮缺少 title 属性 | 添加 title 属性 |
| 知识库"查看完整法规原文"无效 | 接口不存在，跳转到错误 URL | 添加 `/api/admin/regulations/:id` 路由，改为异步加载 |
| 知识库树状图无法规分类 | 前端从 knowledge_base 取数据而非 regulations | 改为直接从 regulations 表读取并分组 |
| 知识库"生成链路"按钮无用 | 功能已不需要但仍在页面 | 移除按钮、对话框及相关 JS 代码 |
