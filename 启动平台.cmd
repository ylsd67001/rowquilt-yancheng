@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
 echo Node.js 20+ required. See README.md.
 pause
 exit /b 1
)
node.exe serve.cjs --setup
if errorlevel 1 pause
endlocal
