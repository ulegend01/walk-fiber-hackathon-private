# Walk: submission package (Fiber Network Product Hackathon)

Status: prepared 2026-12-10 from the repository's own records. **The owner must read, edit and be able to defend every section in their own words before submitting** (the rules say unedited AI text scores poorly). Nothing here claims users, traction, partnerships or market figures that we do not have. Where something is a hypothesis it says so.

[PERSONAL ACTIVITY DETAILS REMOVED]

---

## 1. Project description (short)
Walk is an Android app that turns the steps your phone already counts (Health Connect) into daily goals, streaks, records, achievements, friends, communities and group challenges. It works with no wallet and no crypto knowledge. For organisers who want to reward participation, a sponsor can fund a challenge with a Fiber payment, verified walkers earn rewards into a Walk Wallet, and can withdraw over Fiber. The reward layer is a restricted CKB **testnet** demonstration.

Public download (Alpha 2): https://[HOSTNAME REDACTED]/download/android . Site: https://[HOSTNAME REDACTED] (served from the owner's computer; can be offline).

## 2. Problem statement
People who want to walk more do better in a group, but the tools are poor for ordinary organisers: walking clubs, societies, workplaces and charity walks coordinate in chat groups and spreadsheets, step counts live in separate apps, and paying a small reward to many people is slow and expensive with ordinary payment rails. Existing stake-based apps rely on users risking their own money, which is legally sensitive and excludes many people. (The "organisers use spreadsheets and chats" description is our assumption from experience and has **not** been validated by interviews yet; see section 8.)

## 3. Target audience
Primary (to be validated): organisers of university societies, walking clubs, workplace wellness programmes and charity walks. Secondary: their participants, who only need free challenges. Sponsors (employers, local businesses, event organisers) are optional and come later. Nobody outside the project has validated this audience yet.

## 4. Competitor analysis (desk research, 2026-12-09; claims sourced in `MARKET_RESEARCH.md`)
| Product | Model | Relevance to Walk |
|---|---|---|
| StepBet | Players stake money; those who finish split the pot; the operator keeps about 15% of the gross pot; manually added steps excluded | Shows demand for money-backed motivation; the stake model is gambling-adjacent. Walk uses sponsor-funded rewards, no user stakes |
| Pacer | Mostly free challenges; organiser-set prizes; manual/treadmill activity generally not counted | Free social challenges are the retention core; Walk must be worth using with no reward |
| Sweatcoin | Marketplace commissions, advertising, premium subscription | Shows plausible revenue routes; reports about data sales were **not verified** and are not used |
Walk's intended difference: an organiser-first group product with an optional, transparent payment layer, using Fiber where small frequent payments matter. This is a positioning hypothesis, not a proven advantage.

## 5. Market research
Only first-pass desk research exists (`MARKET_RESEARCH.md`); **no market-size figures are claimed** because none have been gathered from sources. Interview questions for real organisers and users are in `INTERVIEW_QUESTIONS.md`; **no interviews have been held**. Before submission the owner should: read the official announcement and past winners directly, verify any competitor claim against a primary page, and (if possible) hold two or three real organiser conversations.

## 6. Business model (hypotheses, none validated)
1. Free for individuals and communities (growth and retention).
2. Organisation plans or per-campaign administration for organisers/sponsors (the likeliest first revenue).
3. Optional small service fee on sponsored campaigns, disclosed up front.
Not planned: a Walk token, user stakes or gambling-style pots. No revenue exists today.

## 7. User acquisition strategy (plan, nothing executed)
Start with one or two organisers (a campus society or walking group) running a free challenge, then offer an optional sponsored prize; recruit independent testers first (`TESTER_MESSAGE.md`, `TESTER_CHECKLIST.md`); channels are organisers' own groups, direct outreach and word of mouth inside communities. Success measure for the next phase: number of real independent testers who complete setup and the share who return on a second day. **Current count of independent testers: 0** (the owner's two phones and the fixture accounts do not count).

## 8. User validation status (honest)
No independent users, no interviews, no letters of intent. The product has been used on two physical phones by the owner (Xiaomi 13T and Xiaomi 12X) and in automated tests. Alpha 2 is public so that real testers can be recruited now.

## 9. Technical architecture
- **App:** Expo SDK 57 / React Native 0.86, TypeScript, Expo Router. Reads Health Connect step totals with the user's permission (read-only), stores history in a local SQLite database on the phone, and syncs to the server only what the user chooses to share (daily totals). Details in `ARCHITECTURE.md`, `HEALTH_CONNECT_AUDIT.md`.
- **Server:** Node 22 with built-in SQLite (`node:sqlite`), no heavy framework. Accounts, communities, friends, challenges, evidence review, a double-entry wallet ledger in exact integer shannons.
- **Fiber:** two Fiber `0.11.0-rc2` testnet nodes that we run ourselves (no shared public service): Node B backs Walk's liquidity; Node A plays an external user's wallet. RPC is loopback-only and the server refuses anything else.
- **Hosting:** the owner's Windows computer behind a Tailscale Funnel URL. Not production-grade (`HOSTING_OPTIONS.md`).
- **Safety design:** sponsor and wallet features restricted to allow-listed accounts; production activity verification is **fail-closed** (no attestation verifier configured, so production reward claims are locked by design); idempotent payouts that are never resent after an uncertain result and are reconciled by lookup; duplicate-claim and replay protection.

## 10. How Fiber is used (genuine vs internal vs mock)
| Walk action | Mechanism | Genuine Fiber? |
|---|---|---|
| Sponsor funds a campaign | Walk creates a Fiber invoice (`fibt…`) for the budget; the campaign opens only after Fiber reports it **Paid** | Yes (testnet) |
| Wallet deposit | Fiber invoice for the user, credited when Fiber reports **Paid** | Yes (testnet) |
| Reward claim to an external invoice | Fiber payment from Walk's node to the user's invoice | Yes (testnet) |
| Withdrawal from the Walk Wallet | Fiber payment to the user's invoice, reconciled by lookup | Yes (testnet) |
| Reward or milestone credit **into the Walk Wallet** | Internal ledger movement between accounts | **No: accounting entry, not a Fiber payment** |
| Everything in the isolated fixture environment (`backend/test-env/`, "Walk FIXTURE" build) | Mock Fiber | **No: never evidence of settlement** |
Why Fiber: sponsored challenges need many small, frequent, low-fee payments (milestone rewards, payouts to individuals), which is the case where payment channels help. This is a design argument; we have not measured fees or volume at scale.

## 11. Genuine payment evidence (public identifiers only; full detail in `FIBER_TESTNET_PAYMENT_PROOF.md`)
All on CKB testnet with our two nodes, one channel `0xf6f573c9…da94`, `ChannelReady` throughout, no channel opened or closed since:
1. 2026-12-06: direct Node A to Node B payment of 1 CKB, payment hash `0x8a5b3906…539b`, sender `Success`, receiver invoice `Paid`.
2. 2026-12-07: backend-created sponsor funding of 1 CKB, payment hash `0x0cb0eb7d…6fdd`, campaign moved draft to active only after verification.
3. 2026-12-08: "Walk Together: 10K Steps" funding of 1 CKB, payment hash `0xf6affeb1…d970d`, campaign `active`.
4. 2026-12-09: first participant reward payout of 1 CKB from Node B to the participant invoice on Node A, payment hash `0xdc11d14d…fd9f`, payer `Success`, receiver `Paid`, budget 100% paid, duplicate/replay checks sent nothing. The activity was approved by a **human sponsor reviewer** ([ACTIVITY TOTAL REDACTED] from the phone sensor), which is trust-based, **not** cryptographic proof of walking.
5. Wallet ledger (read-only count, 2026-12-10): one deposit credited, one withdrawal paid over Fiber, one reward credit (internal), one external campaign funding; two further deposit requests are pending and unpaid and are not counted as money. A read-only reconciliation on 2026-12-09 found the ledger balanced against the Fiber channel (details: `WALK_FULL_PRODUCT_AUDIT.md` section G and `WALK_HANDOVER_REPORT.md`).
No funds have been moved, no allowances raised and no live campaign changed since those records. Fixture and mock payments are excluded from the list above.

## 12. Campaign reward architecture
Fixed reward per finisher, funded by one budget, with an optional maximum number of rewarded people (refused at creation if capacity × reward exceeds the budget). Milestone campaigns: up to 10 increasing step targets, each with a reward, cumulative or highest-only; maximum liability computed in exact integers. **Guaranteed places** are reserved when a participant joins; joining closes when places are full, so nobody loses a reward to someone claiming faster. Reserved, claimed and released amounts are tracked per participant; unclaimed reservations are released after the claim deadline. Review policy: sponsor-side review of activity evidence within 72 hours; claim deadline is the later of the campaign's claim deadline day or 72 hours after the last approval. Ranked, first-finisher and team **reward models are planned, not built**. The sponsor allowance is 2 CKB, all allocated; it has not been raised.

## 13. Security and custody disclosures (state these plainly in the video and README)
- The wallet is **custodial and testnet-only**, available to allow-listed accounts; mainnet is refused. Test CKB has no real-world value.
- The Android app is **debug-signed** (alpha), hosting is a laptop, activity evidence on testnet is human-reviewed, and Health Connect alone cannot prove a person walked.
- The server stores account data and the daily totals a user chooses to share; it does not store raw Health Connect records. Passwords are hashed server-side; the app stores only a session token, an install identifier and the local fitness database.
- Repository secret scans of the release APK found no private keys, tokens or fixture credentials. No keys, health records or live databases are included in any judge package.

## 14. Demonstration video script (about 4 minutes; owner records and narrates in their own words)
1. (0:00-0:30) The problem and the audience in two sentences. Show the public site.
2. (0:30-1:45) **No wallet needed:** fresh install, Create an account, Health Connect permission, Home with steps and goal, change goal, add a friend, create/join a community, join a free challenge. Show the permission-denied recovery path once (it is a strength).
3. (1:45-2:45) **Sponsored challenge, labelled testnet:** the sponsor's builder (exact maximum cost), funding invoice paid over Fiber, a participant joins and a place is reserved, evidence is reviewed by the sponsor, milestone claimed, withdrawal over Fiber, show the receipt. Say "testnet, custodial, human-reviewed". If the live nodes are not running, show the recorded evidence from `FIBER_TESTNET_PAYMENT_PROOF.md` and say it is a recording.
4. (2:45-3:30) **Limits and honesty:** debug-signed alpha, laptop-hosted, no independent users yet, mock fixtures are not Fiber, wallet only for approved accounts.
5. (3:30-4:00) Roadmap and what we need next.
Do not show: passwords, the owner's personal Health Connect details beyond step counts, private screens of other apps, or any fixture build presented as live.

## 15. Roadmap
Next 2 weeks (post-submission or before it, if time): collect independent tester feedback and fix what they hit; keep Alpha 2 stable. Then: real activity attestation (Play Integrity / key attestation) to retire human review; protected release signing and a managed update channel; managed always-on hosting with Fiber on a private network; non-custodial payouts and wallet-friendly deposit flows; ranked and team reward models; sponsor dashboard analytics; accessibility audit and localisation; iOS HealthKit research; independent security review before any mainnet use. See `LIMITATIONS_AND_ROADMAP.md`.

## 16. Judge-review instructions
1. **Try the app:** install Alpha 2 from the download link (Android 9+, 64-bit, Health Connect). Choose **Create an account** (use any email you control), allow step access, explore Home, Activity, Challenges and Social. Free features need no wallet.
2. **Sponsored/wallet features** are visible only to allow-listed accounts. We will enable a judge account on request (owner decision; this changes no funds). Until then, the evidence is in `FIBER_TESTNET_PAYMENT_PROOF.md` and the demo video.
3. **Run the code:** requires Node 22. `npm ci`, then `npm test` (domain, QR, isolation, upgrade and 83 backend tests; no Fiber node needed, mock Fiber is used) and `npx tsc --noEmit`, `npx expo lint`. Backend only: `cd backend && node --no-warnings --test test/*.test.mjs`. Full instructions: `README.md`; the README commands were re-run from a clean clone on 2026-12-10 (result recorded in `ALPHA2_RELEASE_CHECKLIST.md`).
4. **What is real vs mock:** section 10 above.
5. **Repository access:** the repository is private; the owner provides read access (not yet done).

## 17. Official submission checklist (CKBoost; deadline Fri 18 Dec 2026 23:59 UTC, no extensions)
| Item | State |
|---|---|
| Confirm the "new project" rule with organisers (repo began 2 Dec from an Expo starter; all Walk code written from 7 Dec; see `ELIGIBILITY_TIMELINE.md`) | **Owner: send the message after completing the bracketed sentence truthfully** |
| Team name and members | **Owner** |
| Project summary, audience, market, acquisition, roadmap | Drafted here; **owner to rewrite in own voice** |
| Hosted interface reachable | Live; laptop-dependent. **Owner decision** on stable hosting (`HOSTING_OPTIONS.md`); nothing purchased |
| Video demonstration | **Not recorded** (script above) |
| Technical breakdown with Fiber explanation | This file, `README.md`, `ARCHITECTURE.md`, `FIBER_INTEGRATION.md`, `WALLET_ARCHITECTURE.md` |
| README tested from a clean checkout | Done 2026-12-10 (see checklist) |
| Working public APK | Alpha 2 published and checksum-verified |
| Fiber evidence with real vs mock separated | Section 10 and 11 |
| Independent users / feedback | **0 so far; recruit now** |
| Judge access to the code | **Owner** |
| AI tooling allowance claim (up to $20) | **Owner** (CKBoost) |
| Interview answers (users/organisers) | **Not collected** |
