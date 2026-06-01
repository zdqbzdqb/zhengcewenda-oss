# 备份恢复使用指南

## 概述

本系统提供了完整的备份恢复解决方案，确保数据安全。备份内容包括数据库、上传文件和配置文件，支持一键备份和恢复操作。

## 备份操作

### 执行备份

1. **启动备份脚本**
   - 双击运行 `package-distribute/05-backup.bat`
   - 或在命令行中执行：
     ```batch
     cd package-distribute
     05-backup.bat
     ```

2. **备份过程**
   脚本会自动执行以下步骤：
   - [1/5] 读取数据库配置（从 `backend/.env`）
   - [2/5] 导出数据库（使用 mysqldump）
   - [3/5] 备份上传文件（`backend/uploads/` 目录）
   - [4/5] 备份配置文件（`backend/.env`）
   - [5/5] 生成备份清单并打包为 ZIP

3. **备份完成**
   - 备份文件保存在 `backups/` 目录
   - 显示备份文件路径和大小
   - 临时文件自动清理

### 备份文件说明

**文件命名格式：**
```
backup_YYYYMMDD_HHMMSS.zip
```

**示例：**
```
backup_20260507_143025.zip  (2026年5月7日 14:30:25)
```

**备份内容：**
- `database.sql` - 完整数据库导出（包含存储过程和触发器）
- `uploads/` - 用户上传的文件（法规文档、图片等）
- `.env` - 系统配置文件（数据库连接、JWT密钥等）
- `README.txt` - 备份清单和恢复说明

### 备份前提条件

- MySQL 服务正在运行
- `mysqldump` 命令可用（已添加到系统 PATH）
- `backend/.env` 配置文件存在且正确
- 有足够的磁盘空间（建议至少 500MB）

### 备份失败排查

**问题：找不到 mysqldump 命令**
```
错误: 找不到 mysqldump 命令
```
**解决方法：**
1. 找到 MySQL 安装目录的 bin 文件夹
   - 通常位于：`C:\Program Files\MySQL\MySQL Server 8.0\bin\`
2. 将该路径添加到系统环境变量 PATH
3. 重新打开命令行窗口

**问题：数据库备份失败**
```
错误: 数据库备份失败
```
**解决方法：**
1. 检查 MySQL 服务是否运行：
   ```batch
   net start | findstr MySQL
   ```
2. 验证数据库连接配置（`backend/.env`）
3. 确认用户有导出权限：
   ```sql
   SHOW GRANTS FOR 'your_user'@'localhost';
   ```

**问题：备份文件过小**
```
警告: 数据库导出文件过小 (512 bytes)
```
**解决方法：**
- 可能是数据库为空或导出失败
- 检查数据库是否有数据：
  ```sql
  USE policy_guide;
  SHOW TABLES;
  SELECT COUNT(*) FROM regulations;
  ```

## 恢复操作

### 执行恢复

1. **启动恢复脚本**
   - 双击运行 `package-distribute/06-restore.bat`
   - 或在命令行中执行：
     ```batch
     cd package-distribute
     06-restore.bat
     ```

2. **选择备份**
   - 脚本会列出所有可用的备份文件
   - 显示备份时间和文件大小
   - 输入备份编号（例如：`1`）

3. **查看备份信息**
   - 自动显示备份清单（README.txt）
   - 包含备份时间、数据库名称、备份内容

4. **确认恢复**
   - 系统会显示警告信息
   - 输入 `YES`（大写）确认恢复
   - 输入其他内容则取消操作

5. **恢复过程**
   - [1/5] 解压备份文件
   - [2/5] 读取数据库配置
   - [3/5] 恢复数据库（导入 SQL）
   - [4/5] 恢复上传文件
   - [5/5] 恢复配置文件

6. **恢复完成**
   - 显示后续步骤提示
   - 重启系统以应用更改

### 恢复前注意事项

⚠️ **重要警告：恢复操作会覆盖当前数据！**

**恢复前必须确认：**
1. **停止系统运行**
   - 关闭 `03-start.bat` 启动的服务
   - 确保没有用户正在使用系统
   - 避免数据冲突和文件占用

2. **MySQL 服务正在运行**
   ```batch
   net start MySQL80
   ```

3. **当前数据已备份**（如需保留）
   - 先运行一次 `05-backup.bat`
   - 确保有最新的备份可回退

4. **有足够的磁盘空间**
   - 至少需要备份文件 2 倍的空间
   - 用于解压和临时文件

### 恢复后验证

1. **检查配置文件**
   ```batch
   notepad backend\.env
   ```
   - 验证数据库连接信息
   - 检查 JWT_SECRET 等关键配置

2. **启动系统**
   ```batch
   cd package-distribute
   03-start.bat
   ```

3. **访问系统**
   - 打开浏览器访问：`http://localhost:3001`
   - 使用管理员账号登录（admin / 1qaz2wsx）

4. **验证数据**
   - 检查法规知识库是否完整
   - 测试智能问答功能
   - 查看流程节点是否正常
   - 验证上传的文件是否可访问

### 恢复失败排查

**问题：找不到备份文件**
```
没有找到备份文件
```
**解决方法：**
- 确保 `backups/` 目录存在
- 检查是否有 `backup_*.zip` 文件
- 先运行 `05-backup.bat` 创建备份

**问题：数据库恢复失败**
```
错误: 数据库恢复失败
```
**解决方法：**
1. 确保数据库已创建：
   ```sql
   CREATE DATABASE IF NOT EXISTS policy_guide CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
2. 检查用户权限：
   ```sql
   GRANT ALL PRIVILEGES ON policy_guide.* TO 'your_user'@'localhost';
   FLUSH PRIVILEGES;
   ```
3. 验证 SQL 文件完整性（打开 `database.sql` 检查）

**问题：配置文件冲突**
```
恢复后系统无法启动
```
**解决方法：**
1. 查看备份的配置文件：
   ```batch
   notepad backend\.env.before_restore
   ```
2. 对比差异，手动调整 `backend\.env`
3. 特别注意：
   - `DB_PASSWORD` 是否正确
   - `JWT_SECRET` 是否一致
   - `LLM_API_URL` 是否可访问

**问题：上传文件丢失**
```
警告: 备份中没有 uploads 目录
```
**解决方法：**
- 这是正常情况（如果备份时没有上传文件）
- 如果需要恢复文件，使用包含 uploads 的备份

## 定期备份建议

### 备份频率

**推荐策略：**
- **每日备份：** 在系统使用低峰期（如凌晨 2:00）
- **重要操作前备份：** 
  - 批量导入法规前
  - 系统升级前
  - 数据库结构变更前
- **手动备份：** 完成重要配置后

### 保留策略

**建议保留周期：**
- 最近 7 天：每日备份
- 最近 4 周：每周备份
- 最近 12 月：每月备份

**自动清理脚本示例：**
```batch
@echo off
:: 删除 7 天前的备份
forfiles /p "backups" /m "backup_*.zip" /d -7 /c "cmd /c del @path"
```

### 异地备份

**重要数据建议：**
1. **网络存储**
   - 复制到 NAS 或文件服务器
   - 使用 `robocopy` 自动同步：
     ```batch
     robocopy backups \\server\backups /MIR /R:3 /W:10
     ```

2. **云存储**
   - 上传到阿里云 OSS、腾讯云 COS 等
   - 使用官方 CLI 工具自动上传

3. **移动存储**
   - 定期复制到 U 盘或移动硬盘
   - 存放在安全的物理位置

## 自动化备份（可选）

### 使用 Windows 任务计划程序

1. **打开任务计划程序**
   - 按 `Win + R`，输入 `taskschd.msc`
   - 或搜索"任务计划程序"

2. **创建基本任务**
   - 点击右侧"创建基本任务"
   - 名称：`政府采购系统每日备份`
   - 描述：`每天凌晨 2 点自动备份数据库和文件`

3. **设置触发器**
   - 触发器：每天
   - 开始时间：凌晨 2:00
   - 重复间隔：每天

4. **设置操作**
   - 操作：启动程序
   - 程序或脚本：
     ```
     D:\workplace\zhengcewenda\package-distribute\05-backup.bat
     ```
   - 起始于（可选）：
     ```
     D:\workplace\zhengcewenda\package-distribute
     ```

5. **完成设置**
   - 勾选"完成时打开此任务属性的对话框"
   - 在"条件"选项卡：
     - 取消勾选"只有在计算机使用交流电源时才启动此任务"
   - 在"设置"选项卡：
     - 勾选"如果任务失败，按以下方式重新启动"
     - 尝试重新启动次数：3 次

6. **测试任务**
   - 右键点击任务，选择"运行"
   - 检查 `backups/` 目录是否生成新备份

### 备份脚本增强（可选）

**添加日志记录：**
```batch
:: 在 05-backup.bat 开头添加
set LOG_FILE=backups\backup.log
echo [%date% %time%] 开始备份 >> %LOG_FILE%
```

**添加邮件通知：**
- 使用 PowerShell 发送邮件
- 备份成功/失败时通知管理员

**添加备份验证：**
- 解压备份文件验证完整性
- 检查 SQL 文件语法

## 灾难恢复流程

### 场景 1：数据库损坏

1. 停止系统服务
2. 运行 `06-restore.bat`
3. 选择最近的备份
4. 仅恢复数据库（跳过文件和配置）
5. 重启系统验证

### 场景 2：系统完全重装

1. 安装 MySQL、Node.js、Ollama
2. 创建数据库：
   ```sql
   CREATE DATABASE policy_guide CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. 复制备份文件到新系统
4. 运行 `06-restore.bat` 完整恢复
5. 运行 `03-start.bat` 启动系统

### 场景 3：误删除数据

1. 立即停止系统（防止进一步损坏）
2. 不要执行任何写操作
3. 先备份当前状态（可能需要部分数据）
4. 恢复到误删除前的备份
5. 手动合并必要的新数据

## 常见问题 FAQ

### Q1: 备份需要多长时间？
**A:** 取决于数据量：
- 小型系统（< 100MB）：1-2 分钟
- 中型系统（100MB - 1GB）：3-10 分钟
- 大型系统（> 1GB）：10 分钟以上

### Q2: 备份文件可以在其他机器上恢复吗？
**A:** 可以，但需要注意：
- 目标机器需要相同版本的 MySQL
- 需要调整 `.env` 中的配置（如数据库密码）
- Ollama 模型需要单独安装

### Q3: 可以只恢复数据库，不恢复文件吗？
**A:** 可以，手动操作：
1. 解压备份文件
2. 只导入 `database.sql`：
   ```batch
   mysql -u root -p policy_guide < database.sql
   ```

### Q4: 恢复后为什么智能问答不工作？
**A:** 可能原因：
1. Ollama 服务未启动
2. 模型未下载（`ollama pull qwen3.6:27b`）
3. `.env` 中的 `LLM_API_URL` 配置错误

### Q5: 备份文件可以加密吗？
**A:** 可以，使用 7-Zip 加密：
```batch
7z a -p<password> -mhe=on backup_encrypted.7z backup_20260507_143025.zip
```

### Q6: 如何验证备份文件完整性？
**A:** 
1. 检查文件大小（不应过小）
2. 解压测试：
   ```batch
   powershell -command "Expand-Archive -Path backup.zip -DestinationPath test_restore"
   ```
3. 检查 SQL 文件语法：
   ```batch
   mysql --help | findstr "Distrib"
   ```

## 技术细节

### 备份脚本技术说明

**mysqldump 参数：**
- `--single-transaction`：一致性快照（InnoDB）
- `--routines`：包含存储过程
- `--triggers`：包含触发器

**PowerShell 压缩：**
- 使用 `Compress-Archive` cmdlet
- Windows 10+ 内置，无需额外软件
- 压缩率约 70-90%

**字符编码：**
- 使用 UTF-8（`chcp 65001`）
- 支持中文文件名和路径

### 恢复脚本技术说明

**安全机制：**
- 二次确认（输入 YES）
- 备份当前配置（`.env.before_restore`）
- 详细的错误提示

**幂等性：**
- 可重复执行恢复操作
- 自动清理临时文件

**兼容性：**
- 支持 Windows 7+
- 兼容 MySQL 5.7 和 8.0

## 联系支持

如果遇到备份恢复问题：
1. 查看本文档的"常见问题"部分
2. 检查 MySQL 错误日志
3. 联系系统管理员

---

**文档版本：** v1.0  
**最后更新：** 2026-05-07  
**适用系统版本：** v3.9+
