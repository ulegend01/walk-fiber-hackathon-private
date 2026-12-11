# Walk Admin — owner guide

Walk Admin is the control room for Walk. It is **private**: it opens only on the computer that runs Walk,
at **http://127.0.0.1:8787/admin**. The public address never serves it (it answers "not found").

## Signing in
Email + password + the 6-digit code from your authenticator app. The page signs you out after 30 idle minutes.
Reading pages never asks for your password. Changing something sensitive asks **once**; the confirmation then stays
open for **10 minutes** for related changes. Giving someone administrator access always asks again.

## The sections
| Section | What it is for |
|---|---|
| **Overview** | Real numbers for Today / 7 / 30 days / All time, a health banner, quick actions, recent activity. "Insufficient data" means exactly that — nothing is invented. |
| **Users** | Search people, open one to see what they can do, their wallet, rewards, deposits, withdrawals, faucet use, campaigns. |
| **Challenges & campaigns** | Every sponsored campaign from any organiser plus community challenges. Open one for funding, escrow, reserved rewards, refundable funds, evidence counts, payments. |
| **Communities** | All communities with owner and member counts. |
| **Wallets & transactions** | Money in four separate groups (user, campaign, platform/Fiber backing, flows). Open any transaction to see its full timeline, ledger entries and Fiber evidence. Nothing here can edit a balance. |
| **Faucet** | Status, budget, liquidity, one big Pause/Resume button, per-setting limits with a live "what this means" preview, recent requests. |
| **Evidence reviews** | Pending / approved / rejected evidence with ageing. |
| **Feedback** | Read and resolve tester feedback. |
| **Administrative activity** | Permanent record of every admin change, with reasons. |
| **Analytics** | Funnels, active people, retention (only once there is enough history), most used screens, definitions. |
| **Settings** | Default access policies, administrators, your session. |
| **Advanced** | Node channels, database integrity, uptime. Rarely needed. |

## Common tasks
* **Let someone use the wallet / faucet / sponsor campaigns** — Users → the person → flip the switch under "What this person can do". Each row says *why* it is on: Granted directly, Default policy, Inherited, or Restricted.
* **Pause or stop someone** — flip the same switch off. That records a restriction, which always beats any default.
* **Open Walk to everyone** — Settings → Default access. Choose *Everyone who registers* for wallet access, and *Anyone with wallet access* (or *who has funded their wallet*) for sponsoring. Nothing changes for existing accounts' permissions. New defaults are "only people I approve".
* **Pause the faucet right now** — Faucet → **Pause faucet**. In-flight payments finish; new requests stop.
* **Change a faucet limit** — Faucet → edit the field → read the preview → **Save** (only that field is saved).
* **Mark your own accounts** — Users → person → *Change account type* → Owner/test, so they never count as independent users.
* **Optional sponsor cap** — Users → person → *Set a cap*. A cap is a restriction you may add; sponsors do not need an allowance. *No artificial cap* is not unlimited money: every campaign still needs real funding.

## Faucet — how it behaves
Once the faucet is **Open**, a request from an eligible account is paid **automatically**. You do not approve individual requests.
Always on: testnet-only invoices, Walk-created invoices only, exact-amount match, duplicate protection, rate limits, one payment at a time
per invoice, budget and protected-reserve checks that count in-flight payments, lookup-only recovery for uncertain payments, an emergency pause, and an audit entry for every change.
A lifetime allowance of **0 means no lifetime limit**.

**Ownership proof.** When someone opens the faucet from the Walk app, the app attaches a short-lived signed ticket for *that* invoice (it travels in the
URL fragment and is never sent to a server). Settings → *Require ownership proof for the faucet* makes the ticket mandatory so nobody else can use up
another person's allowance with an invoice they happen to see. It is off by default: pasting an invoice still works, and the worst case is that the owner receives the
CKB they asked for.

## Phone access (private, optional)
The API can open a second **loopback** door (`WALK_ADMIN_PRIVATE_PORT`, already set to 8788) that serves only the admin. To use it from your phone over Tailscale
(tailnet-only, **not** Funnel) run once on the laptop:

```powershell
tailscale serve --bg --https=8443 http://127.0.0.1:8788
```
then open `https://[HOSTNAME REDACTED]:8443/admin` on a phone signed in to your tailnet. This is **not enabled yet** — it changes Tailscale configuration and needs your approval.
Turn it off with `tailscale serve --https=8443 off`. The public Funnel on 443 is untouched.

## If something is down
Run `powershell -NoProfile -File backend/recovery-status.ps1` (read-only). It checks the API, the public address, both Fiber nodes, Tailscale,
the scheduled tasks and the database. Walk Admin → Advanced shows the same, sampled every minute while the API runs.
* API down → `powershell -NoProfile -File backend/restart-api.ps1` (takes a database snapshot first).
* After a restart or power cut, **sign in to Windows**. Walk, the Fiber supervisor and Tailscale's tasks start at *sign-in*, not at power-on
  (Windows cannot start a normal user's tasks before that without storing your password). To make recovery hands-free you would enable Windows automatic sign-in
  and "restore power after loss" in the BIOS — both are your decision; Walk does not change them.
