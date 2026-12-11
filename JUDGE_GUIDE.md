# Walk: a guide for judges

Walk is the entry. It is an Android app people can use every day with no crypto at all: steps from Health Connect, goals, streaks, records, achievements, friends, communities and challenges. **Fiber is what lets a sponsor fund a challenge and pay small rewards instantly.** Walk Admin, the faucet and the payment infrastructure exist only to make that demonstrable.

Download: https://[HOSTNAME REDACTED]/download/android (served from the owner's computer; if it is offline use the demo video and the evidence below).

## What is genuine, what is internal, what is not built

Every claim here can be checked against `FIBER_TESTNET_PAYMENT_PROOF.md`, the Walk Admin transaction pages, or the tests named.

| Feature | Status | Evidence |
|---|---|---|
| Step history, goals, streaks, records, achievements | **Real**, from Health Connect on a real phone | device tests |
| Friends, communities, community challenges | **Real**, server-backed | automated tests; owner's two phones; no independent use measured yet |
| Sponsored campaign funded by an **external Fiber invoice** | **Genuine Fiber payment**: Node A pays an invoice created by Walk's Node B | two live campaigns' funding invoices show `Paid` on Node B |
| Reward paid to a participant's Fiber invoice | **Genuine Fiber payment: 1 claim** has a stored Fiber payment hash. A second claim is recorded as paid **without** a stored hash, so it is not counted as proof | Admin, Money, Transactions |
| Testnet faucet deposit | **Genuine Fiber payment** Node A to Node B (1 CKB on 2026-12-11, credited exactly once) | Admin, Money, Faucet |
| Wallet balances, funding a campaign **from the wallet**, claiming a reward **to the wallet** | **Internal ledger** (double-entry, custodial, testnet). Not a Fiber payment until someone withdraws | Wallet reconciliation on the Money page; backend tests |
| Withdrawal to an external Fiber invoice | Implemented and tested with a mock node; genuine live use is limited by testers not having a Fiber wallet | `CAMPAIGN_TEST_PLAN.md` limitation |
| Step verification | **Human review by the sponsor**, with automatic checks (timing, duplicates, manual entries flagged). Walk does **not** prove steps were walked | `EVIDENCE_POLICY.md` |
| Hardware attestation of steps | **Planned**, not built (sync endpoint is locked) | `ATTESTATION_POLICY.md` |
| Mainnet, real money | **Not supported**. Testnet only, enforced by a network guard | `network-guard.mjs` |

## Fair allocation and milestones

- **Reserved places:** each person who joins reserves a reward place, so a campaign never promises more than it holds; late joiners are told places are gone instead of walking for nothing.
- **Milestone campaigns:** cumulative ladders pay each milestone reached (for example 100/200/[ACTIVITY TOTAL REDACTED]); the sponsor recovers the unearned remainder after the claim deadline (button on the Sponsor screen).
- **No self-dealing:** nobody can approve their own evidence; a sponsor cannot take part in their own campaign; being a sponsor elsewhere does not stop you taking part in another person's.

## A five-minute demonstration

1. Install; register; allow Health Connect; show Home and Activity.
2. Wallet, Deposit, Generate payment request, Get testnet CKB: balance updates itself (a real Fiber payment).
3. Sponsor, Create a campaign ([ACTIVITY TOTAL REDACTED], 0.1 CKB, 3 places), Fund this campaign.
4. Second phone: join, walk [ACTIVITY TOTAL REDACTED], share activity. Sponsor approves. Participant claims: the wallet shows the receipt.
5. Admin (private): Money, Transactions: the lifecycle of each payment and which are Fiber versus internal.

## Honest status

- Independent use: **none measured at the time of writing** (see the final report for the current figure). No users, activity or payments are simulated.
- The service runs on one Windows computer (`AVAILABILITY.md`).
- The signing certificate is an Android debug certificate: fine for sideloaded alpha testing, not for store release.

## Business model (hypotheses, not validated)

Free for individuals and communities; paid organiser/sponsor plans; an optional disclosed service fee on sponsored campaigns. No revenue exists. No token, stakes or gambling pots. See `SUBMISSION_PACKAGE.md`, `MARKET_RESEARCH.md`.

## Where to read more

`ARCHITECTURE.md`, `FIBER_INTEGRATION.md`, `EVIDENCE_POLICY.md`, `LIMITATIONS_AND_ROADMAP.md`, `SUBMISSION_PACKAGE.md`, `OWNER_ADMIN_GUIDE.md`.
