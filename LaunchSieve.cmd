@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || goto missing
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" || goto missing
if not exist "build\desk.html" (
  call npm ci --ignore-scripts || goto fail
  call npm run build || goto fail
)
if not defined CHROME_PATH (
  call node node_modules\playwright-core\cli.js install chromium --only-shell || goto fail
)
node build\cli.js dashboard
if errorlevel 1 goto fail
exit /b 0
:missing
echo Install Node.js 24 LTS from https://nodejs.org/ and reopen LaunchSieve.
pause
exit /b 1
:fail
echo Setup failed. Verify Node.js, network access and extracted files.
pause
exit /b 1
