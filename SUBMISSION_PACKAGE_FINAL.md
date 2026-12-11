# Walk: final submission package (fact sheet; rewrite in your own voice before submitting)

Nothing here claims users, traction or partnerships Walk does not have. At the time of writing the independent-user evidence is thin: one non-owner account ([ACCOUNT IDENTIFIER REDACTED], unclassified) joined a campaign and sent feedback; three non-owner accounts exist in total. Treat these as early signals, not adoption.

## Project description
Walk is an Android fitness and social app on Health Connect: daily steps, goals, streaks and records; friends, communities and challenges; and sponsor-funded wellness campaigns with milestone rewards in testnet CKB. Share images turn milestones into branded pictures people can post themselves.

## Problem
Step challenges rarely survive past week two: rewards are manual, opaque or locked to a company's points. Organisers who want to give a small prize need payment plumbing and trust; walkers cannot see what a sponsor has actually committed.

## Solution
Sponsors fund a campaign up front; the exact maximum liability (places × max reward) is reserved, so a joined walker's reward cannot be taken by someone claiming faster. Walkers join, walk, submit Health Connect evidence, and claim milestone rewards into a Walk Wallet. Everything is shown in plain terms: total rewards, what one person can earn, places left, dates.

## Fiber integration (be precise)
- **Genuine Fiber payments:** faucet payments (Node A → invoices created on Node B), deposits into Walk, campaign funding paid by an external wallet or the faucet, withdrawals and direct payouts. Evidence: `FIBER_TESTNET_PAYMENT_PROOF.md`, payment hashes visible in receipts.
- **Internal ledger (not Fiber):** moving funds from a user's Walk Wallet into a campaign escrow, milestone reward credits and refunds are double-entry entries in Walk's own database. They are labelled as internal everywhere.
- Walk runs two Fiber testnet nodes on the operator's PC; this is a custodial testnet design, not a production wallet.

## Technical architecture
Expo/React Native app (local SQLite for personal data) → Node 22 API (SQLite, exact-integer double-entry ledger, background reconcilers) → Fiber Node A (faucet payer) and Node B (Walk's receiving node) → public HTTPS via Tailscale Funnel. Walk Admin is loopback-only. Details: `ARCHITECTURE.md`, `WALLET_ARCHITECTURE.md`, `FIBER_INTEGRATION.md`.

## Competitive positioning
StepBet-style products make walkers stake their own money; step-to-earn tokens reward movement with volatile assets; employer step apps reward points. Walk's lane: sponsor-funded, capped, transparent campaigns on a payment network, with a consumer fitness product underneath. See `COMPETITOR_RESEARCH_2026-12-11.md`, `MARKET_RESEARCH.md`. Not claimed: market size, retention, adoption.

## Feature inventory (status legend: D = verified on a physical device, A = automated tests, M = mock-Fiber tests, I = independent user)
| Feature | D | A | M | I |
|---|---|---|---|---|
| Steps, goals, streaks, records, charts | yes | yes | - | no |
| Share images (campaign, day, best day, streak) | yes (preview, QR decode, chooser) | no | - | no |
| Friends, communities, community challenges | earlier alphas | yes | - | no |
| Sponsor campaign create, fund, manage, cancel | yes (funding, manage, cover edit) | yes | yes | no |
| Join with reserved places, milestones, claims | earlier alphas | yes | yes | partial (one join) |
| Wallet deposit, faucet with ownership ticket | yes (owner) | yes | yes | no |
| Walk Admin: overview, users, cohorts, feedback, faucet | n/a (browser) | 24 browser journeys | - | - |
Not done: community milestone share cards; own cover upload; Friendly Race/Team Sprint are developer-only screens.

## Genuine payment evidence
Owner's real deposits (2 + 2 + 10 CKB), faucet payments (7 settled, 27.325 CKB total, owner's account), Gentle walk station funded 5.325 CKB by the faucet node through an app ticket (payment hash on the receipt). Source: `PHASE_REPORT_UPDATE_2.md`, `FIBER_TESTNET_PAYMENT_PROOF.md`. Full reconciliation: ledger sum 0, escrow equals campaign funding.

## Demonstration video structure (3 minutes)
1. Problem in one sentence. 2. An independent tester installs Walk and connects Health Connect (record this when a real tester is available; do not stage it). 3. Discover a sponsored campaign: total rewards, places left. 4. Join, walk, submit evidence. 5. Sponsor reviews in the app. 6. Milestone reached, claim, wallet credit. 7. Share image. 8. Sponsor dashboard and the Fiber receipt for funding. Mark mock or owner-only steps on screen.

## Judge walkthrough
`JUDGE_GUIDE.md`: install from the public page, create an account, open Discover, read a campaign page, open the public share link in a browser, view receipts. Admin is private; screenshots of Walk Admin can be provided.

## Business model
Testnet only today. Intended: free for walkers and organisers; sponsors pay a small platform fee on campaign funding; optional paid organiser tooling later. No revenue claimed.

## Roadmap
Always-on hosting and liquidity; non-custodial wallet; stronger activity attestation (current approach is sponsor human review, which is not cryptographic proof); ranked and team rewards; own cover upload; community share cards; iOS.

## Known limitations
Testnet only; custodial; hosted on one Windows PC (no boot-time start yet; no reboot without approval); activity proof is human review; Health Connect permissions or sponsor approval do not prove physical movement; independent testing minimal; dark mode not supported (the app is deliberately light-only); keyboard, offline and session-expiry paths are covered only by automated checks or not yet verified on the device.
