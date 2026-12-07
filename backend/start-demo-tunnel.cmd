@echo off
setlocal
pushd "%~dp0\.."
if errorlevel 1 exit /b 1
if not exist "backend\runtime" mkdir "backend\runtime"
"C:\Program Files\nodejs\node.exe" backend\start-demo-service.mjs tunnel >>"backend\runtime\walk-tunnel-console.log" 2>&1
set RESULT=%ERRORLEVEL%
popd
exit /b %RESULT%
