@echo off
title Antigravity Context Monitor
echo ==============================================
echo  Starting Antigravity Context Monitor...
echo ==============================================
echo.
start "" http://localhost:14888
python "%~dp0server.py"
pause
