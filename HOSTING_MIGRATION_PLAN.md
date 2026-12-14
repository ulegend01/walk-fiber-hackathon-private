# Cloud migration plan (plan only; nothing purchased, moved or restarted)
Companion to `HOSTING_OPTIONS.md` and `MIGRATION_ASSESSMENT.md`. Prices and free-tier terms change and were **not verified now**; check each provider's current page before any decision. Deadline 18 Dec 2026: no live Fiber state moves before submission without your explicit approval.

## What moves, and its risk
| Component | Move risk | Note |
|---|---|---|
| Marketing site (static files) | none | Can be mirrored anywhere static; needs no secrets. |
| Walk API plus SQLite | medium | Single process, single file; copy a consistent snapshot (`VACUUM INTO`), stop the old one first so two APIs never write. |
| Fiber node B (wallet backing) | **high** | Holds channel state and keys. Copying a data directory while the laptop node also runs = duplicate identity = possible loss of funds. |
| Fiber node A (faucet payer / demo external wallet) | high | Same. |
| Backups | low | Add an encrypted offsite copy (see `BACKUP_RECOVERY_RUNBOOK.md`). |

## Recommended path (cheapest and safest)
**Phase 0, now to 17 Dec (no migration):**
1. Keep everything on the laptop; apply the availability steps already documented (power and sleep settings, scheduled tasks, public `/health` check from a phone).
2. Add resilience that costs nothing: a static mirror of the marketing site on a free static host (the Google Drive download does not need the laptop; live challenge cards degrade to the existing "could not be loaded" note). Needs your approval to publish; free hostnames only, no domain purchase.
3. Encrypted offsite backup of the database (not Fiber keys) to a free cloud-storage tier, once you pick a provider and approve.
4. Free uptime monitoring from a third-party account (yours).

**Phase 1, after submission (about 2 to 3 days of work, mostly waiting):**
1. Provision one small always-on Linux VM. Candidates to compare (verify current terms): Oracle Cloud Always Free (generous ARM VM, but account approval and capacity vary and idle instances can be reclaimed), Google Cloud free-tier e2-micro (small, US regions), or a low-cost VPS at a few euros or dollars per month (Hetzner, Contabo and similar). A paid VPS is the most dependable choice for judges; the free tiers are cheaper but less predictable.
2. Run the API there as a systemd service with restart on failure, SQLite on its disk, nightly backup to offsite storage, Tailscale or a reverse proxy for HTTPS, admin listener loopback-only as today.
3. **Do not copy the old Fiber nodes.** Start a fresh Fiber node (new identity) on the VM, open a new testnet channel to a public testnet peer, fund it from the testnet faucet (no real value), point the API at it, then let users withdraw from the old wallet balance normally and retire the laptop nodes last. This avoids any duplicate identity and any key movement. It needs new testnet transactions, so it needs your approval.
4. Cut over with a short maintenance window: stop laptop API, take final snapshot, copy, start VM API, verify `/health`, switch the public hostname (keep the Funnel address as fallback until the app's API URL is updated; the current app build points at `[HOSTNAME REDACTED]`, so the hostname must keep working or a new app release is needed).
5. Rollback: restart the laptop API from the same snapshot; nothing on the laptop is deleted until a week of clean running.

## App connectivity
The Android app calls one API base URL. Existing installs (1.4.10) will keep calling `https://[HOSTNAME REDACTED]`; a VM needs either that exact name (Tailscale node renamed or a Funnel on the VM) or a new app release. Decide before moving.

## Costs (indicative, verify)
Phase 0: free. Phase 1: free tier if one is obtainable, otherwise a small VPS (roughly a few euros or dollars per month). No hosting purchase without your approval.

## Decisions needed from you
1. Approve publishing a static mirror of the website on a free host? 2. Choose an offsite backup provider. 3. Phase 1 after submission: free tier or small paid VPS? 4. Approve the fresh-Fiber-node approach (new testnet channel) over copying node state.
