# Hosting options for testers and judges

Status 2026-12-09. Prices and free-tier limits change often and are **not verified here**; confirm before relying on any figure. Nothing below has been purchased, migrated or exposed.

## What has to run
| Component | Needs | Notes |
|---|---|---|
| Walk API (Node 22, `node:sqlite`) | one long-lived process, persistent disk | SQLite file is the single source of truth; no horizontal scaling |
| Fiber node B (wallet backing, receives payments) | long-lived process, persistent disk for channel state, outbound connectivity to the testnet, inbound reachability for peers | channel state loss can lose funds: back up the node's data directory |
| Fiber node A (demo "external wallet") | same | exists only to demonstrate external settlement |
| Public edge | HTTPS | today a Tailscale funnel hostname |

An ordinary serverless platform (functions, edge workers) cannot host these without changes: the API needs a writable persistent disk and a stable process, and Fiber nodes need persistent local state and long-lived peer connections.

## Options compared
| Option | Persistent disk | Fiber node possible | Secure API-to-Fiber link | Backups | Restart behaviour | Verdict |
|---|---|---|---|---|---|---|
| **Today: laptop + Tailscale funnel** | yes | yes | loopback only (nothing exposed) | manual snapshots | scheduled task; stops when the laptop sleeps or is off | works for development, a single point of failure for judges |
| **Small always-on VPS** (any provider) | yes | yes | loopback or private network, RPC never public | snapshot + offsite copy | systemd unit with restart policy | best fit for testers and judges; modest monthly cost; needs setup |
| **Container platform with a persistent volume** | yes (volume) | yes, if it allows long-lived processes and one volume per service | private networking between services | volume snapshots (varies) | platform restarts; check volume attach semantics | viable; confirm persistent volumes and TCP peering on the chosen tier |
| **Serverless / edge functions** | no | no | n/a | n/a | n/a | not suitable without redesign (managed SQL plus separate Fiber hosting) |
| **Home server / spare PC + Tailscale** | yes | yes | loopback | manual | UPS plus auto-start | cheapest upgrade over a laptop; still depends on home power and network |

## Recommendation (not yet actioned)
1. For judges: move the API and Fiber node B to **one small VPS**, keep RPC bound to `127.0.0.1`, expose only the HTTPS API through a reverse proxy or the existing funnel, copy the SQLite file and Fiber data directory to the VPS **only after approval**, and keep a nightly snapshot offsite.
2. Keep Node A on the laptop as the demonstration "external wallet" (it only needs to reach Node B).
3. Until then, harden the laptop deployment (done today, below).

Decisions needed from the owner: whether to spend money on a VPS, which provider, and approval to migrate the database and Fiber state.

## Improved today on the current deployment
- `backend/preflight.mjs`: validates the demo policy, constructs the service exactly as startup does, checks database integrity and migrates a copy, and confirms Fiber node B answers. A failing check blocks the restart.
- `backend/restart-api.ps1`: preflight, database snapshot, stop, start, health check, and automatic rollback to the last known-good policy file if the API does not become healthy.
- Demo policy changes (adding a campaign) now apply **without any restart**; an invalid edit is rejected and the previous policy keeps applying. Up to five authorised demonstration campaigns are supported.
- Cause of the earlier required restarts: the policy was read once at startup from environment variables set by the launcher. It is now read from the policy file and watched.
