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

## Provider research (prices as read from each provider's own page on 2026-12-10; no purchase made)
Needs: Node 22 API with SQLite, one Fiber node (Rust), a CKB testnet RPC, >=1 GB RAM, >=20 GB disk, public HTTPS, open TCP for Fiber peers.

| Provider | Plan meeting the spec | Price | Backups | Notes |
|---|---|---|---|---|
| Hetzner Cloud | CPX22 (2 vCPU, 4 GB, 80 GB); cheaper CX23 (EUR 5.99) | EUR 16.99/mo excl. VAT (HEL1) | backups from about EUR 1.10/mo; snapshots EUR 0.0143/GB | page marked **unavailable** when read; check console. Arm CAX11 (EUR 6.49) needs aarch64 builds |
| DigitalOcean | Basic 2 GiB, 2 vCPU, 60 GiB | USD 18/mo | 20% of price weekly; snapshots USD 0.06/GB | 3,000 GiB traffic; tax basis not stated |
| Akamai/Linode | 4 GB shared, 2 vCPU, 80 GB | USD 24/mo | not retrieved | USD 100 promo credit terms apply |
| Contabo | Cloud VPS 4: 4 vCPU, 8 GB, 100 GB | EUR 5.76/mo first 24 months (VAT basis unclear) | 1 snapshot included, auto-backup add-on price not shown | cheapest, most spec; commodity provider, check reliability and 24-month lock-in |
| Fly.io | shared-cpu-2x 2 GB + 20 GB volume | about USD 16.39/mo (13.39 + 3.00, my arithmetic) | daily volume snapshots, 5-day retention | persistent volumes yes; raw TCP for Fiber P2P not confirmed on pricing page |
| Railway | usage-based | about USD 53/mo (my arithmetic) | not stated | free tier sleeps and fails spec |
| Render | 2 CPU / 4 GB | USD 85/mo | not stated | too costly; TCP not confirmed |
| Vultr, Oracle Always Free | not retrieved (HTTP 403) | - | - | verify manually |

**Recommendation for the hackathon:** a plain VPS (not a PaaS), because Fiber needs inbound TCP and a persistent disk. Practical order: Hetzner CPX22 if it is purchasable (about EUR 17/mo plus about EUR 1/mo backups), otherwise DigitalOcean Basic 2 GiB (USD 18/mo, about USD 22 with weekly backups). Expect roughly USD 20-25 per month all-in; the hackathon needs about one month. Cheaper Contabo is an option if the 24-month term and unclear VAT basis are acceptable. Migration steps (need your approval first): provision, harden SSH and firewall, install Node and the Fiber binary, copy the SQLite snapshot and Fiber data directories after stopping the laptop services, keep RPC on 127.0.0.1, put HTTPS in front, update the app's embedded endpoint (this needs a new APK, so decide **before** Alpha 2 is published), run the restart preflight, schedule nightly offsite snapshots. Fiber node keys and wallet liabilities are sensitive: move them only with your explicit approval. Because the endpoint is baked into the APK, hosting should be settled before the Alpha 2 build that testers will receive.
