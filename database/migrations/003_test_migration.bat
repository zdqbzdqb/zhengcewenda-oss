@echo off
chcp 65001 >nul
echo ========================================
echo 问答历史记录表迁移测试
echo ========================================
echo.

REM 读取数据库配置
set DB_HOST=localhost
set DB_USER=root
set DB_NAME=policy_guide

echo 请输入MySQL密码:
set /p DB_PASSWORD=

echo.
echo [1/3] 执行迁移脚本...
mysql -h %DB_HOST% -u %DB_USER% -p%DB_PASSWORD% %DB_NAME% < 003_qa_history.sql
if %errorlevel% neq 0 (
    echo 迁移失败！
    pause
    exit /b 1
)
echo 迁移成功！

echo.
echo [2/3] 验证表结构...
mysql -h %DB_HOST% -u %DB_USER% -p%DB_PASSWORD% %DB_NAME% -e "DESCRIBE qa_history;"
if %errorlevel% neq 0 (
    echo 表结构验证失败！
    pause
    exit /b 1
)

echo.
echo [3/3] 插入测试数据...
mysql -h %DB_HOST% -u %DB_USER% -p%DB_PASSWORD% %DB_NAME% -e "INSERT INTO qa_history (question, answer, sources, response_time) VALUES ('测试问题', '测试回答', '[]', 1000);"
mysql -h %DB_HOST% -u %DB_USER% -p%DB_PASSWORD% %DB_NAME% -e "SELECT * FROM qa_history ORDER BY id DESC LIMIT 1;"

echo.
echo [4/3] 清理测试数据...
mysql -h %DB_HOST% -u %DB_USER% -p%DB_PASSWORD% %DB_NAME% -e "DELETE FROM qa_history WHERE question = '测试问题';"

echo.
echo ========================================
echo 迁移测试完成！
echo ========================================
pause
