@echo off
rem ============================================================
rem  easyeda-gateway 一键启动（DeepSeek Harness 本地网关）
rem  启动后保持窗口运行，日志显示:
rem    [gateway] boot ok. ws://127.0.0.1:49621 ...
rem  关闭窗口即停止网关。
rem ============================================================
cd /d "%~dp0.."
title easyeda-gateway (DeepSeek Harness)
node gateway/src/index.mjs
echo.
echo Gateway exited with code %ERRORLEVEL%
pause
