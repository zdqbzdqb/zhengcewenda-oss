@echo off
setlocal

cd /d "%~dp0"

echo Starting backend...
start "Backend" cmd /c start-backend.bat

timeout /t 3 /nobreak >nul

echo Starting frontend...
start "Frontend" cmd /c start-frontend.bat

echo.
echo Services started:
echo Backend: http://localhost:3003
echo Frontend: http://localhost:5174
