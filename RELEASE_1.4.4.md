# Walk 1.4.4 (alpha 3) — release notes

**Published 2026-12-11.** Supersedes 1.4.3 (1.4.2 was withdrawn earlier the same day; see `RELEASE_1.4.3.md`).

## What changed (from the owner's own test of 1.4.3)
- **Funding success screen**: confirmation, campaign name, confirmed amount, reward model, most one person can earn, places open, dates and status. **View campaign** is the main button, then Share campaign, Open sponsor dashboard and View payment receipt.
- **Funding and lifecycle are separate**: one shared status logic (`backend/src/campaign-lifecycle.mjs`) gives *Awaiting payment / Starts soon / Open / Full or Reward pool used up / Ended, claims open / Completed / Closed / Cancelled*. A funded campaign that starts tomorrow says "Starts soon", not "Active", and explains that places can be reserved from the start date, not before. The same logic drives the API, every app screen and the public share page.
- **Campaign cards**: a milestone campaign reads "3 milestones · 100–[ACTIVITY TOTAL REDACTED] · Earn up to 0.1 CKB · 4 places left" instead of "[ACTIVITY TOTAL REDACTED]". Fixed campaigns show the real target and reward per finisher. Never the whole budget.
- **Exhausted campaigns**: a campaign with no reward capacity is no longer "OPEN" and no longer offers Join. The reason is shown (places full, or pool used up). Organizers see **Manage campaign** instead of Join.
- **Manage campaign** (new): edit before and after publication with a review step (existing vs proposed, extra funding, refund), participant protection, cancel-before-start with full refund, change history, and updates visible to participants. Details and limits below.
- **Faucet web page**: when ownership protection is on, the page says up front "Start in Walk" with an Open Walk button and a download link, instead of asking for a pasted invoice and then refusing it. Protection is unchanged.
- **Deposit success**: amount received, updated balance, date and time, network, View receipt, Back to wallet. Receipts say whether a Fiber payment came from the Walk testnet faucet or from an outside wallet.
- Developer tools link removed from release builds. Dates use one format ("11 Dec 2026").
- Unlimited-sponsor accounts (the cause of the 1.4.2 crash) are covered by the device route sweep.

## What organizers can change
| Situation | Allowed | Not allowed |
|---|---|---|
| Before start, nobody joined | name, description, dates, step goal, rewards, milestones, places, budget (extra funding is taken from the wallet; reductions return only money nobody is owed), claim deadline | going below the money the reward places can cost |
| Anyone joined, or started | name, description, **extend** end date and claim deadline, add places, add budget, lower the step goal | shorten dates, raise requirements, lower or reshape rewards, remove taken places, move the start date |
| Cancel | before start with nobody joined: full refund to wallet | anything else; close after the claim deadline instead |
Every change is stored with who, when, previous and new values, and the funding movement, and shown to the organizer; participants see plain-language updates on the campaign page. Not supported yet: cover image, visibility change, invitation settings, raising rewards after people joined, push notifications to participants.

## Identity of the published file
| | |
|---|---|
| Package / version | `com.walklab.healthconnect`, 1.4.4, versionCode 14 |
| Size | 53,975,003 bytes |
| SHA-256 | `1e4ecf2b7dd1e183a76b6fe70dceca595a3118a281d39bd2272eb3f43869d256` |
| Signing certificate SHA-256 | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` (Android debug certificate, same as before) |

## Checks
[PERSONAL ACTIVITY DETAILS REMOVED]
