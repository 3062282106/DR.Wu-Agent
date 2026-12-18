@echo off
setlocal
set "PSHOST=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if not exist "%PSHOST%" set "PSHOST=powershell.exe"
"%PSHOST%" -NoProfile -ExecutionPolicy RemoteSigned -STA -File "%~dp0scripts\setup.ps1"
if errorlevel 1 pause
