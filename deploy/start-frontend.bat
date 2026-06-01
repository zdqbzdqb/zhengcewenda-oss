@echo off
setlocal

cd /d "%~dp0frontend"

if not exist "node_modules" (
    echo ERROR: node_modules not found
    exit /b 1
)

if not exist "dist" (
    echo ERROR: dist folder not found, run build first
    exit /b 1
)

npm run preview -- --port 5174
