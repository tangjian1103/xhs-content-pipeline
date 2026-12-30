@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [ERROR] Node.js not found. Please install Node.js 18+ from https://nodejs.org
  echo Then double-click this file again.
  echo.
  pause
  exit /b 1
)
node scripts\launch.js
echo.
pause
