# Walk operator guide (host laptop)

Walk's live service runs on one Windows laptop: the Walk API (port 8787), two Fiber nodes (A on 8227 as an external-wallet stand-in and faucet payer, B on 8237 as Walk's backing node) and a Tailscale Funnel exposing `https://[HOSTNAME REDACTED]`. If the laptop sleeps, loses internet or is off, the app cannot sync and the public site is down. Local fitness data in the app keeps working.

## Daily check (2 minutes)
1. `curl https://[HOSTNAME REDACTED]/health` returns `{"status":"ok"}`.
2. Open `/admin` > Finance: no warnings, ledger "Balanced", both nodes reachable, no uncertain payments.
3. Keep Windows from sleeping while plugged in (Power settings > Never sleep).

## Safe restart of the API (keeps a database snapshot first)
`powershell -File backend/restart-api.ps1` (preflight, snapshot to `backend/runtime/walk-restart-*.sqlite`, stop, start, health check). Never kill the Fiber nodes or the tunnel to restart the API.

## Backups
Each restart makes a snapshot. Copy `backend/runtime/*.sqlite` and `backend/runtime/admin.key`, `platform.key` to an offline drive weekly. **Without `admin.key`, administrator authenticators cannot be decrypted** (an owner reset by a second admin or re-bootstrap is then needed).

## After a Windows restart (status: scheduled tasks exist, a full reboot test was NOT performed in this build)
Scheduled tasks present: `WalkDemoApi` (Ready), `WalkFiberRecoverySupervisor` (Running). `WalkDemoTunnel` is **Disabled**: the tunnel relies on Tailscale's own persistent Funnel setting; confirm after any reboot that the health URL above answers. If not, sign in to Tailscale and re-enable Funnel for port 8787.

## First-time administrator setup (one time, needs the owner's decision)
1. Create/sign in the owner account in the Walk app.
2. `node backend/src/admin-bootstrap.mjs <owner email>` prints an authenticator secret once. Add it to an authenticator app.
3. Open `/admin`, sign in with email, Walk password and code. Admin sessions expire after 30 minutes idle.
4. Optional hardening: set `WALK_ADMIN_LOOPBACK_ONLY=true` to make `/admin` reachable only from this laptop.

## Opening the faucet (needs owner approval of the funding plan)
Set `WALK_FAUCET_RPC_URL=http://127.0.0.1:8227/` (Node A, loopback only) and restart. The faucet is created CLOSED. Open it from Admin > Finance > Faucet limits (super administrator, password re-entry). Emergency stop: "Pause faucet now" in Admin, or set `WALK_FAUCET_DISABLED=true` and restart.

## Never
Expose Fiber RPC ports, put keys or the admin secret in the app/repo, or edit the database by hand.

## Findings from the 2026-12-11 recovery investigation (no reboot was performed)
- `WalkDemoTunnel` is a **legacy Cloudflare quick-tunnel task, disabled on purpose**. Public access now uses Tailscale Funnel (`https://[HOSTNAME REDACTED]` -> `127.0.0.1:8787`, status "Funnel on"), configured inside Tailscale and kept by the `Tailscale` Windows service (start type Automatic, running). The register script refuses to change that route.
- `WalkDemoApi` (logon trigger + 1-minute repeat), `WalkFiberRecoverySupervisor` (logon trigger, restarts the Fiber nodes) and both Fiber nodes (`fnn.exe`) are running now.
- **Gap:** the Walk tasks start at *user logon* ([LOCAL USER PATH REDACTED]), not at boot. After a Windows restart the public service returns only once [LOCAL USER PATH REDACTED] is signed in (automatic sign-in or a manual sign-in). Tailscale itself starts at boot. This is expected behaviour, not tested by rebooting.
- To test safely: with the owner's authorization, restart Windows, sign in, and confirm `/health` on the public URL answers within ~2 minutes and the Admin finance page shows both nodes ready.
