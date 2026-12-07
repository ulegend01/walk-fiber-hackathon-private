$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$serviceScript = Join-Path $PSScriptRoot 'start-demo-service.mjs'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Path
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable -Hidden
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $account
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited

$specifications = @(
  @{ Name = 'WalkDemoApi'; Service = 'api'; Description = 'Walk demo HTTPS API using the existing local SQLite database.' },
  @{ Name = 'WalkDemoTunnel'; Service = 'tunnel'; Description = 'Walk HTTPS Quick Tunnel forwarding to the loopback API only.' }
)

foreach ($specification in $specifications) {
  if (-not (Test-Path -LiteralPath $serviceScript)) {
    throw "Missing launcher: $serviceScript"
  }
  $task = Get-ScheduledTask -TaskName $specification.Name -ErrorAction SilentlyContinue
  if ($task -and $task.Description -notlike 'Walk demo*') {
    throw "Refusing to replace an unrelated scheduled task named $($specification.Name)."
  }
  $action = New-ScheduledTaskAction -Execute $node -Argument "`"$serviceScript`" $($specification.Service)" -WorkingDirectory $projectRoot
  if (-not $task) {
    Register-ScheduledTask -TaskName $specification.Name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $specification.Description | Out-Null
    Write-Output "Registered $($specification.Name) for the current user's next logon."
  } else {
    Set-ScheduledTask -TaskName $specification.Name -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
    Write-Output "Repaired $($specification.Name) launch action."
  }
}

$taskNames = @('WalkDemoApi', 'WalkDemoTunnel')
foreach ($taskName in $taskNames) {
  Start-ScheduledTask -TaskName $taskName
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Milliseconds 500
    if ((Get-ScheduledTask -TaskName $taskName).State -ne 'Running') { break }
  }
  $taskInfo = Get-ScheduledTaskInfo -TaskName $taskName
  if ($taskInfo.LastTaskResult -ne 0) { throw "$taskName failed with result $($taskInfo.LastTaskResult)." }
}

$apiResponse = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health' -TimeoutSec 5
if ($apiResponse.status -ne 'ok') { throw 'Walk API health check failed.' }
$tunnelMarker = '127.0.0.1:8787'
$namedSettingsPath = Join-Path $PSScriptRoot 'runtime\cloudflare-tunnel.json'
if (Test-Path -LiteralPath $namedSettingsPath) {
  $namedSettings = Get-Content -LiteralPath $namedSettingsPath -Raw | ConvertFrom-Json
  $tunnelMarker = [string]$namedSettings.name
}
$tunnelProcess = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | Where-Object {
  $_.ExecutablePath -eq (Join-Path $projectRoot 'tools\cloudflared.exe') -and $_.CommandLine.Contains($tunnelMarker)
}
if (-not $tunnelProcess) { throw 'Walk tunnel process is not running. Check backend/runtime/walk-tunnel-task.log.' }

Write-Output 'Walk demo API and tunnel are healthy. These hidden current-user tasks will relaunch them at logon.'
