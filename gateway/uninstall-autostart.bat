@echo off
rem 取消网关开机自启动
schtasks /Delete /TN "easyeda-deepseekharness-gateway" /F >nul 2>&1
echo [OK] 已取消网关开机自启动。
pause
