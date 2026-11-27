@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH. Please install Node.js first.
    pause
    exit /b 1
)

echo Starting SunTronic Amiga Paula Player on http://127.0.0.1:8088 ...
start "" cmd /c "timeout /t 1 /nobreak >nul && start http://127.0.0.1:8088"
node server.js
