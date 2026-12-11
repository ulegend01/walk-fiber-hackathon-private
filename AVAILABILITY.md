# Walk platform availability: what recovers by itself, what does not

Written 2026-12-11. Facts below come from this machine's scheduled tasks and `backend/recovery-status.ps1`; the hosting section lists options only: **nothing has been purchased or migrated**.

## What recovers automatically today

| Failure | Recovery | How fast | Needs a signed-in Windows session? |
|---|---|---|---|
| Walk API process stops or crashes | Task `WalkDemoApi` re-runs every minute; a second copy exits harmlessly (port in use) | under 1 minute (seen live on 2026-12-11) | yes |
| A Fiber node stops | `WalkFiberRecoverySupervisor` restarts it with its existing keys and data folder (identities unchanged) | about a minute | yes |
| Tailscale | Windows service, start type Automatic, runs before sign-in | at boot | **no** |
| Payments paid while the app was closed | The API now credits paid deposits and confirms paid campaign funding every 20 s | seconds after the API is up | yes (API) |
| Withdrawals/claims in flight at a crash | Queue is persisted; the worker resumes; uncertain payments are never retried blindly | on restart | yes |
| Database damage | Hourly integrity sampling, daily consistent copy kept 14 days (`backend/runtime/backups/walk-YYYY-MM-DD.sqlite`), snapshot before every deploy | daily | yes |
| Faucet running dry | Admin health checks warn (see `FAUCET_OPERATIONS.md`) | about a minute | yes |

## What does not recover without you

1. **Windows restart before anyone signs in.** The API and Fiber tasks start at *user sign-in*, not at boot. After a power cut or Windows Update restart, Walk stays down until you sign in. Tailscale comes back by itself but has nothing to forward to.
2. **Laptop asleep, lid closed, battery flat, no internet.** Everything is offline. Phones that open Walk see "could not reach the shared service"; local data on the phone is unaffected.
3. **Your home connection / Tailscale Funnel** is the single public entrance.

## Safe improvements, in order of cost

1. **Windows automatic sign-in** (your decision; it stores your Windows password on the machine, readable by anyone with physical access). With it, a reboot recovers the whole stack with no action from you. Safer variant: sign-in only after a restart you do not trigger is not possible to separate; decide on the trade-off yourself. I did not change this.
2. **Power settings:** never sleep on AC (`powercfg /change standby-timeout-ac 0`), ignore lid close on AC, and set the BIOS "restore on AC power loss" to "Power On". Not changed.
3. **Windows Update active hours** so it does not restart in the day.
4. **Run the tasks as SYSTEM at boot:** rejected for now. The Fiber nodes' keys and data live in your user profile; running them as another account would create *different* node identities or break access to the existing channels. Do not do this without a planned migration.
5. **Dedicated always-on machine** (an old PC or mini PC at home on a UPS): same software, same keys copied once. Cheapest real reliability fix; needs a one-time, carefully supervised key/data move.
6. **Cloud host:** see below. Requires moving node keys and channel state, which is the risky part.

## Hosting alternatives (all need your approval; prices and free tiers change, so check before relying on any of this)

| Option | Cost | Good | Limits |
|---|---|---|---|
| Keep the PC, add auto sign-in + power settings + UPS | UPS only | no migration, identities untouched | home power/internet, single machine |
| Spare computer at home | free if owned | same as above, can be left on | still home internet |
| Small VPS (Hetzner, DigitalOcean, Vultr class) | a few dollars a month | real uptime, boots on its own, static address | must run two Fiber nodes plus API; migration of keys and channels; you operate patches |
| "Always free" cloud tiers (for example Oracle Cloud ARM) | free, card for sign-up | enough CPU/RAM for this | account can be reclaimed if idle; availability varies; same migration work |
| App platforms (Fly.io, Railway, Render) | not free for a persistent volume as far as I know | simple deploys for the API | Fiber nodes need a persistent disk and a stable P2P port; poor fit for the nodes |
| Static hosting (GitHub Pages, Cloudflare Pages) | free | the judge-facing site and APK download could live there with no PC dependence | cannot run the API or wallet |

**Recommendation for the hackathon window:** (1) host the *website, README and APK* on free static hosting so judges can always read and download, and (2) keep the live API on this PC with power settings fixed, plus a recorded demo video as a fallback. Move the nodes to a VPS after the hackathon, as a planned, tested migration.

## After an unplanned restart: owner checklist

1. Sign in to Windows. Wait two minutes.
2. Run `powershell -File backend\recovery-status.ps1`. Every line should say OK.
3. Open Walk Admin, Overview: "Needs attention" must be empty.
4. If a node is down, see OWNER_ADMIN_GUIDE.md, "If something is down". Never delete a Fiber data folder.

## Restoring a backup

1. Stop only the API process (not the Fiber nodes).
2. Copy the newest good file from `backend\runtime\backups\` over `backend\data\walk.sqlite`.
3. Start the API (`backend\restart-api.ps1` or let the task start it). Reconciliation re-checks every invoice against the Fiber node, so a slightly old copy cannot invent or lose confirmed payments; withdrawals made after the backup must be compared with the node's payment list before anyone is told they are safe.

## Start at boot instead of at sign-in: findings and proposed change (not applied)

What exists now (read from Task Scheduler, 2026-12-11):

| Task | Trigger | Runs as | Notes |
|---|---|---|---|
| `WalkDemoApi` | at sign-in, then every minute | your user, "Interactive" | starts the API only if port 8787 is free (a second copy exits harmlessly) |
| `WalkFiberRecoverySupervisor` | at sign-in | your user, "Interactive" | an executable kept **outside the repository**, under `Documents\Codex\2026-12-04\...\scripts\fiber\`. Back it up with the project; losing that folder loses node recovery |

"Interactive" tasks only exist while you are signed in. Windows offers two ways to run a task without a signed-in session:

1. **Store your Windows password in the task** ("Run whether user is logged on or not"). Not recommended: the password is kept on the machine.
2. **S4U logon type** (runs as *you*, no password stored, starts at boot). Files in your profile stay reachable, so the existing Fiber node folders and keys keep **the same identity**. Limits: no access to network shares, no HKCU registry hive, no desktop. Walk's node scripts do not need those, **but this has not been tested here**, and the Fiber supervisor executable's behaviour under S4U is unknown.

Proposed, to be done only with your approval and a reboot you choose:
1. Add an *At startup* trigger (delay 60 s) to `WalkDemoApi`, switch its principal to S4U (`-LogonType S4U`), keep the sign-in trigger.
2. Check whether the Fiber supervisor allows a second copy before giving it a boot trigger (two supervisors must never start two node processes on the same data folder). If unsure, use a **separate wrapper** that starts it only when no `fnn.exe` is running.
3. Reboot once when you are present. After 3 minutes run `backend\recovery-status.ps1` from a normal session: every line should say OK. If not, undo: set the principal back to Interactive and delete the startup trigger.

Power cut recovery also needs the BIOS setting "restore on AC power loss: on" and Windows set to never sleep on AC.

Nothing in this section was changed; no reboot was done.
