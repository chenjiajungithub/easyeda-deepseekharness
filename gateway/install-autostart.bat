@echo off
rem ============================================================
rem  注册网关开机自启动（Windows 计划任务）
rem  执行一次后，本地网关将随登录自动运行，无需手动启动。
rem  卸载：运行 gateway\uninstall-autostart.bat
rem ============================================================
set "BAT=%~dp0start.bat"
schtasks /Create /TN "easyeda-deepseekharness-gateway" /TR "\"%BAT%\"" /SC ONLOGON /RL LIMITED /F >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [OK] 网关已注册开机自启动：
    echo      任务名：easyeda-deepseekharness-gateway
    echo      下次登录后会自动启动网关（gateway\start.bat）。
    echo      如需取消，运行 gateway\uninstall-autostart.bat
) else (
    echo [提示] 注册失败。请以管理员身份运行本脚本，或改用：
    echo        node %~dp0..\gateway\src\index.mjs
)
timeout /t 5 >nul
