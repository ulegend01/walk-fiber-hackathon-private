$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$apiScript = Join-Path $PSScriptRoot 'start-demo-api.cmd'
$tunnelScript = Join-Path $PSScriptRoot 'start-demo-tunnel.cmd'
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable -Hidden
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $account
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited

$specifications = @(
  @{ Name = 'WalkDemoApi'; Script = $apiScript; Description = 'Walk HTTPS demo API using the existing local SQLite database.' },
  @{ Name = 'WalkDemoTunnel'; Script = $tunnelScript; Description = 'Walk HTTPS Quick Tunnel forwarding to the loopback API only.' }
)

foreach ($specification in $specifications) {
  if (-not (Test-Path -LiteralPath $specification.Script)) {
    throw "Missing launcher: $($specification.Script)"
  }
  $task = Get-ScheduledTask -TaskName $specification.Name -ErrorAction SilentlyContinue
  if (-not $task) {
    $action = New-ScheduledTaskAction -Execute $env:ComSpec -Argument "/d /c `"$($specification.Script)`"" -WorkingDirectory $projectRoot
    Register-ScheduledTask -TaskName $specification.Name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $specification.Description | Out-Null
    Write-Output "Registered $($specification.Name) for the current user's next logon."
  } else {
    Write-Output "$($specification.Name) already exists; left its task definition unchanged."
  }
}

$apiTask = Get-ScheduledTask -TaskName 'WalkDemoApi'
$apiListening = [bool](Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort 8787 -ErrorAction SilentlyContinue)
if (-not $apiListening -and $apiTask.State -ne 'Running') {
  Start-ScheduledTask -TaskName 'WalkDemoApi'
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Seconds 1
    $apiListening = [bool](Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort 8787 -ErrorAction SilentlyContinue)
    if ($apiListening) { break }
  }
}
if (-not $apiListening) { throw 'Walk API did not begin listening on 127.0.0.1:8787.' }

$tunnelTask = Get-ScheduledTask -TaskName 'WalkDemoTunnel'
$tunnelRunning = [bool](Get-Process -Name cloudflared -ErrorAction SilentlyContinue)
if (-not $tunnelRunning -and $tunnelTask.State -ne 'Running') {
  Start-ScheduledTask -TaskName 'WalkDemoTunnel'
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Seconds 1
    $tunnelRunning = [bool](Get-Process -Name cloudflared -ErrorAction SilentlyContinue)
    if ($tunnelRunning) { break }
  }
}
if (-not $tunnelRunning) { throw 'Cloudflared did not start. Check backend/runtime/walk-tunnel-task.log.' }

Write-Output 'Walk demo API and tunnel processes are running. Read the active Quick Tunnel URL from backend/runtime/walk-tunnel-task.log.'
