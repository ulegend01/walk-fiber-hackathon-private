# Is Walk available, healthy and reconciled? (operator checklist)

Run the first command any time; it changes nothing.

```powershell
powershell -NoProfile -File backend/recovery-status.ps1
```

| Question | Where | Healthy looks like |
|---|---|---|
| API up? | recovery-status: "Task WalkDemoApi", `http://127.0.0.1:8787/health` | `{"status":"ok"}` |
| Public URL up? | `https://[HOSTNAME REDACTED]/health` | `{"status":"ok"}` |
| Both Fiber nodes? | recovery-status: "fnn.exe processes" | 2 running |
| Tailscale Funnel? | recovery-status: "Tailscale service" | Running |
| Database sound? | recovery-status: "Database integrity" | quick_check=ok |
| Backups fresh? | newest file in `backend/runtime/backups/` | under 1 hour old (hourly copies, newest 96 kept) |
| Money reconciled? | Walk Admin → Wallets: ledger total | exactly 0; escrow per campaign equals its funding |
| Payments settling? | Walk Admin → Faucet and Wallets | no deposit/withdrawal stuck pending beyond its expiry |
| Node liquidity? | Walk Admin → Faucet → node health | faucet node has spendable CKB; Walk node has inbound for deposits |

**Restarting safely:** `powershell -NoProfile -File backend/restart-api.ps1` (snapshots the database first, restarts, checks health). Never stop Fiber nodes or Tailscale to restart the API.

**Restoring a backup (tested in isolation on 2026-12-11):** stop the API, copy a file from `backend/runtime/backups/` over `backend/data/walk.sqlite`, start the API. Verified: the copy passes `integrity_check`, its wallet ledger sums to 0 and row counts match the moment it was taken. Older financial events than the backup are lost on restore, which is why backups are hourly.

**Not automatic yet:** starting everything at boot before anyone signs in (see AVAILABILITY.md: a Scheduled Task running at startup with stored credentials, or "run whether user is logged on or not"). Proposed, not applied; the laptop has not been rebooted and will not be without your approval.

**Never exposed publicly:** Walk Admin (loopback only, public path answers 404), Fiber RPC ports (127.0.0.1 only), the private admin listener (8788).
