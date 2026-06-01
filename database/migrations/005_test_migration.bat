@echo off
chcp 65001 >nul
echo ========================================
echo 测试 Migration 005: 密码策略增强
echo ========================================
echo.

REM 设置数据库连接信息
set DB_HOST=localhost
set DB_USER=root
set /p DB_PASS=请输入MySQL密码:
set DB_NAME=policy_guide

echo.
echo [1/4] 执行迁移...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% < 005_password_policy.sql
if %errorlevel% neq 0 (
    echo 迁移执行失败！
    pause
    exit /b 1
)
echo 迁移执行成功！

echo.
echo [2/4] 验证表结构...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% -e "DESCRIBE users;"
if %errorlevel% neq 0 (
    echo 表结构验证失败！
    pause
    exit /b 1
)

echo.
echo [3/4] 检查新增字段...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% -e "SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_COMMENT FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA='%DB_NAME%' AND TABLE_NAME='users' AND COLUMN_NAME IN ('password_changed_at', 'force_password_change');"

echo.
echo [4/4] 检查索引...
mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASS% %DB_NAME% -e "SHOW INDEX FROM users WHERE Key_name='idx_force_password_change';"

echo.
echo ========================================
echo 测试完成！
echo ========================================
echo.
echo 如需回滚，请运行: mysql -u%DB_USER% -p %DB_NAME% ^< 005_rollback.sql
echo.
pause
