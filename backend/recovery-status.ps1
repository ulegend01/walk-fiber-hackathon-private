# Read-only health report for the Walk host: API, both Fiber nodes, Tailscale, scheduled tasks and the database.
# It changes nothing. Run it after the laptop starts or whenever something looks wrong:
#   powershell -NoProfile -File backend/recovery-status.ps1
$ErrorActionPreference = 'Continue'
function Row($name, $ok, $detail) { $mark = if ($ok) { 'OK  ' } else { 'FAIL' }; Write-Host ("[{0}] {1,-28} {2}" -f $mark, $name, $detail); if (-not $ok) { $script:bad++ } }
$script:bad = 0

try { $h = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health' -TimeoutSec 5; Row 'Walk API (local)' ($h.status -eq 'ok') "status=$($h.status)" } catch { Row 'Walk API (local)' $false 'not answering on 127.0.0.1:8787' }
try { $h = Invoke-RestMethod -Uri 'https://pc.taildc88c4.ts.net/health' -TimeoutSec 10; Row 'Public address (Funnel)' ($h.status -eq 'ok') 'reachable from the internet' } catch { Row 'Public address (Funnel)' $false 'not reachable (Tailscale or the API may be down)' }
foreach ($n in @(@('Fiber node A (faucet)', 8227), @('Fiber node B (Walk backing)', 8237))) {
  try { $body = '{"jsonrpc":"2.0","id":1,"method":"list_channels","params":[{}]}'; $r = Invoke-RestMethod -Uri "http://127.0.0.1:$($n[1])/" -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 5
    $ready = @($r.result.channels | Where-Object { $_.state.state_name -eq 'ChannelReady' }).Count; Row $n[0] ($ready -gt 0) "$ready channel(s) ready" } catch { Row $n[0] $false "not answering on port $($n[1])" }
}
$ts = Get-Service -Name Tailscale -ErrorAction SilentlyContinue; Row 'Tailscale service' ($ts -and $ts.Status -eq 'Running') $(if ($ts) { $ts.Status } else { 'not installed' })
foreach ($t in 'WalkDemoApi', 'WalkFiberRecoverySupervisor') {
  $task = Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
  if ($task) { $info = Get-ScheduledTaskInfo -TaskName $t; Row "Task $t" ($task.State -ne 'Disabled') "state=$($task.State); last result=$($info.LastTaskResult); last run=$($info.LastRunTime)" } else { Row "Task $t" $false 'missing' }
}
$fnn = @(Get-Process fnn -ErrorAction SilentlyContinue).Count; Row 'fnn.exe processes' ($fnn -ge 2) "$fnn running (expect 2)"
$db = Join-Path $PSScriptRoot 'data\walk.sqlite'
if (Test-Path $db) { $q = & node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});console.log(Object.values(d.prepare('PRAGMA quick_check').get())[0])" $db 2>$null; Row 'Database integrity' ($q -eq 'ok') "quick_check=$q" } else { Row 'Database file' $false 'missing' }
$up = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime; Write-Host ("Last boot: {0}" -f $up)
if ($script:bad -eq 0) { Write-Host "`nAll checks passed." } else { Write-Host "`n$($script:bad) check(s) need attention. See OWNER_ADMIN_GUIDE.md, 'If something is down'." ; exit 1 }
