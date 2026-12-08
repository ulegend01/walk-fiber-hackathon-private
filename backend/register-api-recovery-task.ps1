$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$serviceScript = Join-Path $PSScriptRoot 'start-demo-service.mjs'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Path
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$taskName = 'WalkDemoApi'
$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($task -and $task.Description -notlike 'Walk demo*') {
  throw "Refusing to replace an unrelated scheduled task named $taskName."
}

$action = New-ScheduledTaskAction -Execute $node -Argument "`"$serviceScript`" api" -WorkingDirectory $projectRoot
$logon = New-ScheduledTaskTrigger -AtLogOn -User $account
$recheck = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
  -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Days 365)
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew -StartWhenAvailable -Hidden `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited

if ($task) {
  Set-ScheduledTask -TaskName $taskName -Action $action -Trigger @($logon, $recheck) `
    -Principal $principal -Settings $settings | Out-Null
} else {
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($logon, $recheck) `
    -Principal $principal -Settings $settings `
    -Description 'Walk demo API recovery: starts at user logon and checks local health each minute.' | Out-Null
}

Start-ScheduledTask -TaskName $taskName
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  Start-Sleep -Milliseconds 500
  if ((Get-ScheduledTask -TaskName $taskName).State -ne 'Running') { break }
}
$taskInfo = Get-ScheduledTaskInfo -TaskName $taskName
if ($taskInfo.LastTaskResult -ne 0) { throw "Walk API recovery launcher exited with $($taskInfo.LastTaskResult)." }
$health = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health' -TimeoutSec 5
if ($health.status -ne 'ok') { throw 'Walk API health check failed.' }
Write-Output 'Walk API logon launch and one-minute recovery check are registered. The current API stayed healthy.'
