@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or later is required.
  pause
  exit /b 1
)
echo Starting read-only demo. Open the printed URL and enter Read token.
node src\server.mjs
pause
