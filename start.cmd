@echo off
setlocal
set "PSHOST=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if not exist "%PSHOST%" set "PSHOST=powershell.exe"
"%PSHOST%" -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\start.ps1"
if errorlevel 1 pause
