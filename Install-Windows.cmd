@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS from https://nodejs.org/en/download first.
  echo Then open this file again.
  pause
  exit /b 1
)
node scripts/install-source.mjs
if errorlevel 1 (
  echo Installation failed. See the message above.
  pause
  exit /b 1
)
echo You can close this window. Use the PDMU Tests shortcut next time.
pause
