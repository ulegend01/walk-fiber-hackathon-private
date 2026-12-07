@echo off
setlocal
pushd "%~dp0\.."
if errorlevel 1 exit /b 1
if not exist "backend\runtime" mkdir "backend\runtime"
"%CD%\tools\cloudflared.exe" tunnel --no-autoupdate --url http://127.0.0.1:8787 --logfile "%CD%\backend\runtime\walk-tunnel-task.log" >>"backend\runtime\walk-tunnel-console.log" 2>&1
set RESULT=%ERRORLEVEL%
popd
exit /b %RESULT%
