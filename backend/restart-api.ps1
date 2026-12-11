# Safe API restart: preflight -> database snapshot -> stop -> start -> health check -> automatic policy rollback if unhealthy.
# Usage: powershell -File backend\restart-api.ps1
$ErrorActionPreference = 'Continue'   # native stderr warnings (node ExperimentalWarning) must not abort; exit codes are checked explicitly
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$policy = Join-Path $root 'backend\runtime\testnet-demo-policy.json'
$policyBackup = Join-Path $root 'backend\runtime\testnet-demo-policy.last-good.json'

Write-Host '1/5 preflight'
node backend\preflight.mjs
if ($LASTEXITCODE -ne 0) { Write-Host 'Preflight failed: the API was NOT restarted.'; exit 1 }

Write-Host '2/5 database snapshot'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
node --no-warnings backend\snapshot.mjs "backend\runtime\walk-restart-$stamp.sqlite"
if ($LASTEXITCODE -ne 0) { Write-Host 'Snapshot failed: the API was NOT restarted.'; exit 1 }

Write-Host '3/5 stop'
$c = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
"deploy $(Get-Date -Format o)" | Set-Content backend\runtime\api-restart-requested.txt
if ($c) { Stop-Process -Id $c.OwningProcess -Force }
for ($i = 0; $i -lt 20; $i++) { Start-Sleep 1; if (-not (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue)) { break } }
Start-Sleep 12   # the scheduled task may relaunch the service by itself

Write-Host '4/5 start'
if (-not (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue)) { Start-ScheduledTask -TaskName WalkDemoApi }

Write-Host '5/5 health check'
$healthy = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep 1
  try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health' -TimeoutSec 2; if ($r.status -eq 'ok') { $healthy = $true; break } } catch { }
}
if ($healthy) {
  Copy-Item $policy $policyBackup -Force
  Write-Host "Healthy. Snapshot: backend\runtime\walk-restart-$stamp.sqlite"
  exit 0
}
Write-Host 'API did not become healthy.'
if (Test-Path $policyBackup) {
  Write-Host 'Rolling back the demo policy to the last known good copy and retrying once.'
  Copy-Item $policyBackup $policy -Force
  Start-ScheduledTask -TaskName WalkDemoApi
  Start-Sleep 15
  try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health' -TimeoutSec 3; if ($r.status -eq 'ok') { Write-Host 'Recovered after rollback.'; exit 2 } } catch { }
}
Write-Host 'STILL DOWN: check backend\runtime\walk-api-task.log. The snapshot above is untouched.'
exit 3
