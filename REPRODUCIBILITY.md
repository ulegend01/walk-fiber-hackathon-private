# Reproducibility, infrastructure and demo contingency

## Fresh-checkout test (done 11 Dec 2026)
A clean `git clone` of this repository, then the README's first steps:
* `npm ci` completed (it prints npm audit notices; none block).
* `cd backend && node --no-warnings --test test/*.test.mjs` → **148 pass, 0 fail**, with no Fiber node needed (the suite uses a mock Fiber client).
Not re-run from the clean clone: `npx tsc --noEmit`, `npx expo lint` (they pass in the working copy), the Android build (needs the Android SDK and the signing keystore), and anything against real Fiber nodes. Mock payments are labelled mock everywhere and are not evidence of Fiber.

## Local demonstration, three levels
| Level | What you need | What it proves |
|---|---|---|
| 1. Tests | Node 22, `npm ci` | The rules, ledger and review logic work (mock Fiber). |
| 2. Isolated stack | `backend/runtime/iso/start-mock.sh` + `tools/admin-e2e` journeys | Whole screens and journeys on a throw-away database, mock payments. Never present as genuine. |
| 3. Real Fiber testnet | Two `fnn` nodes with a funded channel, the API (`backend/start-demo-service.mjs`), the app on an Android phone | Genuine payments; follow `DIRECT_PAYOUT_EVIDENCE.md`. |

## Infrastructure status
Checked with `backend/recovery-status.ps1` on 11 Dec: API healthy; public address reachable; Fiber nodes A and B each report 1 channel ready; Tailscale running; scheduled tasks present; 2 `fnn` processes; database integrity ok. The `WalkDemoTunnel` task is disabled (the public address uses Tailscale Funnel).
* **Backups:** hourly SQLite copies in `backend/runtime/backups` (8 kept). A restore rehearsal on a copy passed (integrity ok, 4 users, ledger sums to zero). A snapshot is also written before every restart.
* **Restart recovery:** `backend/restart-api.ps1` performs preflight, snapshot, stop, start, health check. On start the API re-examines unfinished payments by lookup only.
* **Payment reconciliation:** `wallet.reconcile()` runs inside every money movement; `tools/admin-e2e/reconcile-trace.mjs` is the full read-only trace (`RECONCILIATION_REPORT.md`).
* **Liquidity (read 11 Dec):** Node B local 33.225 CKB (all that Walk can send), remote 365.775 CKB.
* **Single point of failure:** the whole service is one laptop on one home connection. Power, sleep, Windows update or Wi-Fi loss takes it down. Not rebooted; no hosting purchased.

## Fiber Forge and migrating infrastructure
I did not evaluate Fiber Forge in depth and recommend **no migration before the deadline**: the current setup works, is documented and has recovery tooling. Moving nodes or channels risks the funds and identities. Revisit after the hackathon if a hosted option is wanted; ask before any purchase.

## Contingency if public connectivity fails during judging
1. **Keep the laptop awake and on power** (owner action; no reboot without approval). Test `https://[HOSTNAME REDACTED]/health` from a phone on mobile data the morning of judging.
2. **Judges receive instead:** (a) the demo video (record it, owner action) which shows Fiber-connected behaviour; (b) the screenshots and visual review pack; (c) `DIRECT_PAYOUT_EVIDENCE.md` with hashes they can compare with their own testnet explorer or node; (d) private repository access with the 3-level run instructions above.
3. **Local fallback on the laptop:** `node --no-warnings backend/start-demo-service.mjs` on loopback plus `adb reverse tcp:8787 tcp:8787` so a USB-connected phone talks to the local API without the internet. (Not rehearsed end to end yet; do one dry run.)
4. **If a Fiber node is down:** `backend/recovery-status.ps1` shows which; the `WalkFiberRecoverySupervisor` task restarts them. Money movement pauses safely by itself if Node B cannot be reached.
5. **Say plainly** to judges which mode they are seeing (live testnet, local fallback, or recorded).
