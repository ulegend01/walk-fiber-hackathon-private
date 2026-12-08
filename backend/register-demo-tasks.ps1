$ErrorActionPreference = 'Stop'

# Keep the existing compatibility entry point safe for the current Tailscale Funnel deployment.
& (Join-Path $PSScriptRoot 'register-api-recovery-task.ps1')

$legacyTunnel = Get-ScheduledTask -TaskName 'WalkDemoTunnel' -ErrorAction SilentlyContinue
if ($legacyTunnel -and $legacyTunnel.Description -like 'Walk demo*' -and $legacyTunnel.State -ne 'Disabled') {
  Disable-ScheduledTask -TaskName 'WalkDemoTunnel' | Out-Null
}

$tailscale = 'C:\Program Files\Tailscale\tailscale.exe'
if (-not (Test-Path -LiteralPath $tailscale -PathType Leaf)) { throw 'Tailscale CLI was not found; Funnel configuration was not changed.' }
$funnelStatus = & $tailscale funnel status 2>&1 | Out-String
if ($LASTEXITCODE -ne 0 -or $funnelStatus -notmatch 'proxy http://127\.0\.0\.1:8787') {
  throw 'The existing Tailscale Funnel route to Walk port 8787 is not active. This script will not change the route.'
}
if ($funnelStatus -match '8227|8237') { throw 'Funnel status unexpectedly mentions a Fiber RPC port.' }
Write-Output 'Walk API recovery is configured; the existing Tailscale Funnel route is active and unchanged.'
