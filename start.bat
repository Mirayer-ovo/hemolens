@echo off
setlocal
chcp 65001 >nul
title HemoLens - 贫血智能分诊助手
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [HemoLens] 未找到 Node.js。请安装 Node.js 18 或更高版本后重试。
  echo https://nodejs.org/
  pause
  exit /b 1
)

set OPEN_BROWSER=1
echo.
echo [HemoLens] 正在启动本地服务...
echo [HemoLens] 浏览器会自动打开；关闭本窗口或按 Ctrl+C 可停止服务。
echo.
node server.js

if errorlevel 1 (
  echo.
  echo [HemoLens] 服务异常退出，请查看上方错误信息。
  pause
)
endlocal
