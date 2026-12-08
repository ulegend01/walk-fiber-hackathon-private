@echo off
setlocal
pushd "%~dp0\.."
if errorlevel 1 exit /b 1
if not exist "backend\runtime" mkdir "backend\runtime"
set WALK_API_HOST=127.0.0.1
set WALK_API_PORT=8787
set WALK_DATABASE_PATH=backend\data\walk.sqlite
set WALK_FIBER_RPC_URL=http://127.0.0.1:8237/
set WALK_REWARD_NETWORK=testnet
set WALK_REQUIRE_HTTPS=true
set WALK_ALLOWED_ORIGINS=
set WALK_ATTESTATION_VERIFY_URL=
set WALK_ATTESTATION_API_KEY=
"C:\Program Files\nodejs\node.exe" backend\src\server.mjs >>"backend\runtime\walk-api-task.log" 2>&1
set RESULT=%ERRORLEVEL%
popd
exit /b %RESULT%
