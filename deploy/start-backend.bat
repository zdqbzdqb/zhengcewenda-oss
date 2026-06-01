@echo off
setlocal

cd /d "%~dp0backend"

if not exist "node_modules" (
    echo ERROR: node_modules not found
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js not found in PATH. Is Node.js installed?
    pause
    exit /b 1
)

if not exist "uploads" mkdir uploads
if not exist "uploads\imports" mkdir uploads\imports

set NODE_ENV=production
set JWT_SECRET=offline-deploy-secret-key-change-me
set DB_HOST=localhost
set DB_PORT=3306
set DB_USER=root
set DB_PASSWORD=
set DB_NAME=policy_guide
set PORT=3003
set CORS_ORIGIN=http://localhost:5174

:: LLM 配置
set OLLAMA_BASE_URL=http://localhost:11434
set LLM_API_URL=http://localhost:11434
set LLM_MODEL=qwen3.6:9b
set LLM_EMBED_MODEL=nomic-embed-text
set LLM_NUM_CTX=32768
set LLM_NUM_PREDICT=2048
set DB_CONNECTION_LIMIT=10

echo Starting Policy Guide Backend...
echo PORT=%PORT% DB_HOST=%DB_HOST% LLM_MODEL=%LLM_MODEL%
echo.

:: Capture ALL output (stdout+stderr) to log for debugging
echo [%DATE% %TIME%] Starting backend... > server.log
echo PORT=%PORT% DB_HOST=%DB_HOST% LLM_MODEL=%LLM_MODEL% >> server.log
echo. >> server.log

node src\index.js >> server.log 2>&1
if errorlevel 1 (
    echo.
    echo ==============================================
    echo  BACKEND CRASHED! See error details below:
    echo ==============================================
    type server.log
    echo.
    echo Full log saved to: backend\server.log
    pause
)
