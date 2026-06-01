@echo off
chcp 65001 >nul
echo ========================================
echo 审计日志功能测试脚本
echo ========================================
echo.

REM 设置数据库连接信息
set DB_HOST=localhost
set DB_USER=root
set DB_NAME=policy_guide

REM 提示输入密码
set /p DB_PASS=请输入MySQL密码:

echo.
echo [1/4] 应用迁移 - 创建审计日志表...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% < 004_audit_logs.sql
if %errorlevel% neq 0 (
    echo [错误] 迁移失败
    pause
    exit /b 1
)
echo [成功] 审计日志表已创建

echo.
echo [2/4] 验证表结构...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% -e "DESCRIBE audit_logs;"
if %errorlevel% neq 0 (
    echo [错误] 表结构验证失败
    pause
    exit /b 1
)

echo.
echo [3/4] 检查索引...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% -e "SHOW INDEX FROM audit_logs;"

echo.
echo [4/4] 查询初始数据...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% -e "SELECT * FROM audit_logs LIMIT 5;"

echo.
echo ========================================
echo 测试完成！
echo ========================================
echo.
echo 审计日志表已成功创建，包含以下索引：
echo - idx_user (user_id)
echo - idx_action (action)
echo - idx_created (created_at)
echo - idx_target (target_type, target_id)
echo - idx_username (username)
echo.
echo 后续步骤：
echo 1. 启动后端服务: cd backend ^&^& npm start
echo 2. 登录系统触发审计日志记录
echo 3. 访问管理页面查看审计日志
echo.
pause
