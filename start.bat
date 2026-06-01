@echo off

echo ============================================
echo    Policy Guide System - Startup Script
echo ============================================
echo.

echo [1/6] Checking environment...
node -v >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install Node.js 18+
    echo Download: https://nodejs.org/
    pause
    exit /b 1
)
echo [OK] Node.js installed

echo [2/6] Checking MySQL...
mysql --version >nul 2>&1
if errorlevel 1 (
    echo [WARNING] MySQL not found. Make sure MySQL is installed
    echo Download: https://www.mysql.com/
) else (
    echo [OK] MySQL installed
)

echo [3/6] Installing backend dependencies...
cd /d "%~dp0backend"
if not exist node_modules (
    call npm install
    if errorlevel 1 (
        echo [ERROR] Backend dependencies failed
        pause
        exit /b 1
    )
) else (
    echo Backend dependencies ready, skipping
)

echo [4/6] Installing frontend dependencies...
cd /d "%~dp0frontend"
if not exist node_modules (
    call npm install
    if errorlevel 1 (
        echo [ERROR] Frontend dependencies failed
        pause
        exit /b 1
    )
) else (
    echo Frontend dependencies ready, skipping
)

echo [5/6] Starting backend service...
start "PolicyGuide-Backend" cmd /k "cd /d %~dp0backend && node src/index.js"

echo [6/6] Starting frontend service...
start "PolicyGuide-Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ============================================
echo    Services starting...
echo ============================================
echo.
echo Backend API:  http://localhost:3001
echo Frontend: http://localhost:5175
echo.
echo Admin Password: 1qaz2wsx
echo.
echo Open http://localhost:5175 in browser
echo.
pause
