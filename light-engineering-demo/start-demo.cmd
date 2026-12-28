@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 or newer is required. Install it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
echo Regenerating the engineering report and baseline downloads...
node scripts\build-report.mjs
echo Starting the local demo server on http://127.0.0.1:4173 ...
start "IMM-26 demo server" /min cmd /c "node src\server.mjs"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:4173/"
endlocal
