@echo off
setlocal
cd /d "%~dp0"

where node.exe >nul 2>&1
if errorlevel 1 goto :missing_node
where npm.cmd >nul 2>&1
if errorlevel 1 goto :missing_npm

echo Node.js version:
node -v
echo npm version:
call npm.cmd -v
if errorlevel 1 goto :missing_npm

if exist "node_modules" goto :run
echo Installing dependencies for the first launch...
call npm.cmd install
if errorlevel 1 goto :install_failed

:run
echo Starting Reflect_Codex at http://localhost:5173/
call npm.cmd run dev -- --host --port 5173 --open
set "result=%errorlevel%"
echo.
echo Reflect_Codex stopped.
pause
exit /b %result%

:missing_node
echo Node.js was not found. Install Node.js LTS from https://nodejs.org/ and run again.
pause
exit /b 1

:missing_npm
echo npm.cmd was not found. Reinstall Node.js with npm and run again.
pause
exit /b 1

:install_failed
echo Dependency installation failed. Check the network and try again.
pause
exit /b 1
