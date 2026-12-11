# Hosting migration assessment (11 Dec 2026)

Nothing has been purchased, shut down, copied off the laptop or migrated. This is an assessment and a plan for the owner to approve.

## 1. Today's single point of failure (measured)
Everything runs on one Windows laptop (15 GB RAM): the Walk API (Node 22, SQLite), two Fiber nodes (`fnn` v0.11.0-rc2: node A faucet payer on 8227, node B Walk backing on 8237, one 399 CKB channel between them) and Tailscale Funnel, which publishes `https://[HOSTNAME REDACTED]` to the internet.
- **Found tonight:** the laptop was **on battery (46%, discharging)**. Power plan is Balanced: sleep after 10 minutes idle on mains, 20 minutes on battery. Sleep stops the API, both Fiber nodes and the public address. It has stayed up since the 8 Dec boot only because it is in use.
- Other single points: home internet and power; Windows updates restarting the PC; a third-party CKB RPC (`https://testnet.ckbapp.dev/`, set in both Fiber configs); one Fiber channel.

## 2. What Walk actually needs (measured, so a small server is enough)
| Item | Measured |
|---|---|
| API process | about 24 MB RAM |
| Each Fiber node | about 22-24 MB RAM; data folders 104 MB and 72 MB |
| Database | 1.7 MB (+1.1 MB WAL); hourly backups 13 MB for a day |
| CPU | negligible (fnn about 215 CPU-seconds over 3 days each) |
| Open ports | none needed inbound: node A/B talk to each other locally; the API is published by a tunnel |
| Bandwidth | the APK is 54 MB: 30 testers x 3 downloads is about 5 GB; each new version about 1.6 GB; everything else is kilobytes |
**Minimum:** 1 vCPU, 1 GB RAM, 10 GB disk. **Comfortable:** 2 vCPU, 2-4 GB RAM, 40 GB disk, 1+ TB/month. Do not compile `fnn` on the server (Rust builds need several GB); use an official release binary of the same version. I did not confirm that a Linux release asset exists for v0.11.0-rc2: **check this first**, it is a blocker if absent.

## 3. Options and exact costs
Verified today from the vendors' own pages:
- **Oracle Cloud Always Free: 0.** Official doc now says Ampere A1 is "the first 1,500 OCPU hours and 9,000 GB hours per month", which is **2 OCPU / 12 GB** (InfoQ, 3 Jul 2026, reports this replaced 4 OCPU / 24 GB from 15 Jun 2026; the doc does not say whether upgraded accounts keep the larger amount, so treat that as unconfirmed). Also two AMD micro VMs (1/8 OCPU, 1 GB each), 200 GB total block storage, 10 TB/month outbound, 20 GB object storage. Risks: "out of host capacity" errors are common for A1; **idle reclamation** (an A1 instance is idle if CPU, network and memory 95th percentile are all under 20% for 7 days, which Walk will be); signup, card and region rules were not stated on the pages I read; Oracle can refuse or close accounts.
- **Hetzner Cloud: CX23 2 vCPU/4 GB/40 GB NVMe, EUR 5.99/month excl. VAT (about EUR 72/year), 20 TB traffic, EU datacentres (Nuremberg, Helsinki); CAX11 (Arm) EUR 6.49.** Both showed "currently unavailable" when read. Backups/snapshots extra (snapshot EUR 0.0143 per GB-month).
- **Hackathon credits: none found.** The announcement as I read it offers an up-to-$20 AI tooling allowance only. Ask the organisers whether any hosting credit exists; do not assume.
Not verified in this session (marked as estimates, check before relying): other low-cost VPS providers typically list USD 4-6/month; a domain name typically costs about USD 10-15/year; Cloudflare R2 / Backblaze B2 free tiers (about 10 GB) for offsite backups and downloads; Tailscale personal plan is what you use today.

## 4. Recommendation
1. **Now (cost 0):** keep the laptop on mains power, stop it sleeping (needs your yes, see section 8), no Windows restart overnight.
2. **Phase 1 (within about 2 days of approval; low risk): move the API, database and website/APK to a small VPS; leave both Fiber nodes on the laptop**, reached over Tailscale. Accounts, campaigns, feedback, balance views, claims to the Walk Wallet and downloads then work even if the laptop is off; only Fiber payments (deposits, withdrawals, faucet, direct payouts) wait for the laptop, and Walk already treats an unreachable node as "pause money movement", not as a failure. No Fiber state is touched.
3. **Phase 2 (after Phase 1 is stable, preferably after rehearsal; higher risk):** move the two Fiber nodes to the VPS (section 6). A VPS has a public IP, which would also let outside people connect their own Fiber nodes to Walk's node B, which the laptop behind home internet cannot offer. Reasonable to do after the hackathon submission if the deadline is tight.
4. **Host:** Oracle Always Free if an instance can be created and you accept reclamation risk (mitigate by upgrading to pay-as-you-go, which Oracle says does not charge for free-tier resources, and by running a light keep-alive check); otherwise **Hetzner CX23, EUR 5.99/month**, which I would choose for reliability when it becomes available. Do not buy anything until you decide.

## 5. Keeping every existing link and APK working
The API address is **compiled into the app**: `EXPO_PUBLIC_WALK_API_URL=https://[HOSTNAME REDACTED]`. 1.4.7 and 1.4.8 installs, shared campaign links (`/c/<id>`), QR codes and the download page all use it, and cannot be repointed after installation.
- **Cutover that changes nothing for users:** install Tailscale on the VPS, log it in as device name **pc** (first rename or remove the laptop's device `pc`), and enable Funnel there. The same hostname then reaches the VPS. Verify with the public health check and the APK hash before and after.
- **Professional endpoint:** buy a domain (about USD 10-15/year, unverified) and put it in front of the VPS (Cloudflare proxy or tunnel is free). Ship the next app version with the new address, and **keep the Funnel hostname alive indefinitely** for installed apps and old links. The Node server must answer for both host names.
- Funnel has undisclosed bandwidth limits; move APK downloads to the domain or to object storage (R2 or Oracle's 20 GB) so installs do not depend on it. Cloudflare Pages has a per-file size limit that I believe is below 54 MB (unverified), so use object storage or the VPS itself for the APK.

## 6. Moving the Fiber nodes safely (Phase 2)
**Never run two copies of a node identity.** A copy that started from older channel state and then publishes it can cost the channel's funds. Safe order, with the old node proven stopped before the new one ever starts:
1. Rehearse with a **throwaway** pair of new nodes (new identities, no channel, no funds): copy a laptop-created data folder to the VPS, start the Linux binary, and confirm the Windows to Linux database copy and key handling work. Rehearsal moves no real state.
2. Announce a maintenance window; set the API to pause money movement; confirm no pending withdrawals or payments (`list_payments`, no in-flight TLCs on the channel).
3. Stop the API, then node B, then node A. Take a verified snapshot (SQLite and both fnn folders) and checksum it.
4. Copy over the tailnet. Verify checksums. **Disable the laptop nodes first** (rename their folders, remove auto-start). Only then start node A and B on the VPS with the same version, the key password supplied by a root-only file.
5. Verify: same node public keys, channel `ChannelReady`, balances 365.775 / 33.225 CKB, `reconcile` gap still exactly 2.0 CKB. Start the API, test one small payment inside the approved test budget.
6. **Rollback:** possible only until the VPS nodes first start. After that the VPS holds the newest state, so recovery means restoring from its own backups, never reviving the laptop copy.
**Fallback if the database will not move between operating systems:** cooperatively close the channel (funds return on chain to the nodes' own addresses, small fees) and open a new channel from the VPS nodes. That keeps Walk's commitments (about 31.2 CKB owed to users) covered but needs on-chain testnet CKB for fees and takes time, so schedule it outside peak testing.
Also move, not regenerate: the API's secrets under `backend/runtime` (platform secret, admin key, authenticator secret), the demo policy file, environment settings, the public assets and the APK. Losing the platform secret would break sessions and hashed visitor data. User emails and password hashes would then sit with a cloud provider: **needs your approval.**

## 7. Recovery, administration and backups on the VPS
- **Automatic recovery:** systemd units with `Restart=always` for API, node A and node B; start on boot; a health-check timer that restarts a stalled API; unattended security updates; disk and memory alerts to you.
- **Secure administration:** no public SSH. Tailscale SSH only; firewall denies all inbound except what the tunnel needs; Walk Admin stays loopback-only and is reached through an SSH or Tailscale port forward, never published.
- **Offsite backups:** keep the hourly SQLite snapshots; add an encrypted copy (restic, client-side encryption) to a second provider's free object storage every hour, plus an encrypted Fiber-folder backup after any channel change. Test a restore monthly. The laptop currently has no offsite copy at all.

## 8. Decisions I need from you (no action taken)
- Approve changing the laptop power plan so it never sleeps on mains power (`powercfg`, a system setting), and plug it in now.
- Approve creating an account and an instance with Oracle (free) or buying Hetzner (EUR 5.99/month) or another host, and which.
- Approve moving the API, database, secrets and APK to that host (Phase 1), and separately approve Phase 2 (Fiber nodes).
- Approve a domain purchase (about USD 10-15/year).
- Approve an encrypted offsite backup provider.
