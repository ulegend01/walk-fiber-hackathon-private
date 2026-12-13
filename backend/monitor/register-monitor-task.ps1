# Registers the availability monitor to start at logon and restart if it ever exits. Safe to run again (replaces the task). Does not touch the API, Fiber or Tailscale.
$node = 'C:\Program Files\nodejs\node.exe'
$script = Join-Path $PSScriptRoot 'availability-monitor.mjs'
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$script`"" -WorkingDirectory (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
Register-ScheduledTask -TaskName 'WalkAvailabilityMonitor' -Action $action -Trigger $trigger -Settings $settings -Description 'Records Walk availability and attributes downtime (sleep, internet, Tailscale, API, Fiber).' -Force | Out-Null
Start-ScheduledTask -TaskName 'WalkAvailabilityMonitor'
Get-ScheduledTask -TaskName 'WalkAvailabilityMonitor' | Get-ScheduledTaskInfo | Select-Object LastRunTime, LastTaskResult
