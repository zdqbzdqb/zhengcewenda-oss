@echo off
setlocal

cd /d "%~dp0frontend"

if not exist "node_modules" (
    echo ERROR: node_modules not found
    exit /b 1
)

set NODE_ENV=production
npx vite build

echo Build complete. Output in dist folder.
