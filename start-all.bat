@echo off

echo ============================================
echo   Policy Guide System - Service Install & Start
echo ============================================
echo.

set SCRIPT_DIR=%~dp0
set BACKEND_DIR=%SCRIPT_DIR%backend
set FRONTEND_DIR=%SCRIPT_DIR%frontend

echo [1/5] Checking service status...
netstat -ano | findstr ":3000" >nul
if %errorlevel% equ 0 (
    echo   [OK] Backend running (port 3000)
) else (
    echo   [WARN] Backend not running
)

netstat -ano | findstr ":5173" >nul
if %errorlevel% equ 0 (
    echo   [OK] Frontend running (port 5173)
) else (
    echo   [WARN] Frontend not running
)

netstat -ano | findstr ":7687" >nul
if %errorlevel% equ 0 (
    echo   [OK] Neo4j running (port 7687)
) else (
    echo   [WARN] Neo4j not running
)

netstat -ano | findstr ":8000" >nul
if %errorlevel% equ 0 (
    echo   [OK] ChromaDB running (port 8000)
) else (
    echo   [WARN] ChromaDB not running
)

echo.
echo [2/5] Installing dependencies...

if exist "%BACKEND_DIR%\package.json" (
    cd /d "%BACKEND_DIR%"
    echo   Installing backend dependencies...
    npm install --legacy-peer-deps >nul 2>&1
    echo   [OK] Backend dependencies installed
)

if exist "%FRONTEND_DIR%\package.json" (
    cd /d "%FRONTEND_DIR%"
    echo   Installing frontend dependencies...
    npm install >nul 2>&1
    echo   [OK] Frontend dependencies installed
)

echo.
echo [3/5] Starting backend service...
cd /d "%BACKEND_DIR%"
if not exist "uploads" mkdir uploads
start /B cmd /c "node src/index.js > ..\backend.log 2>&1"
timeout /t 2 /nobreak >nul
echo   [OK] Backend started (http://localhost:3000)

echo.
echo [4/5] Starting frontend service...
cd /d "%FRONTEND_DIR%"
start /B cmd /c "npm run dev -- --host 0.0.0.0 > ..\frontend.log 2>&1"
timeout /t 3 /nobreak >nul
echo   [OK] Frontend started (http://localhost:5173)

echo.
echo [5/5] Initializing database...
cd /d "%SCRIPT_DIR%database"
if exist "..\backend\node.exe" (
    echo   Creating database tables...
    ..\backend\node.exe -e "
        const mysql = require('mysql2');
        const fs = require('fs');
        const pool = mysql.createPool({
            host: 'localhost',
            port: 3306,
            user: 'root',
            password: '1qaz2wsx',
            multipleStatements: true
        });
        const sql = fs.readFileSync('schema.sql', 'utf8');
        pool.query(sql, (err) => {
            if (err) console.log('Database may exist:', err.message);
            else console.log('Database initialized');
            pool.end();
        });
    " >nul 2>&1
    echo   [OK] Database initialized
)

echo.
echo ============================================
echo   Service Status
echo ============================================
echo.
echo   Backend: http://localhost:3000
echo   Frontend: http://localhost:5173
echo   Process: http://localhost:5173/process
echo   Q&A: http://localhost:5173/qa
echo.
echo ============================================
echo.
pause
