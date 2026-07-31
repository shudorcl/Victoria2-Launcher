@echo off
setlocal

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-test.ps1" %*
exit /b %ERRORLEVEL%
