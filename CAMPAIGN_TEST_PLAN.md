# Genuine multi-user campaign test plan

Purpose: prove the whole lifecycle with **real people, real phones, real walking** and genuine Fiber payments. Nothing in this plan creates fake participants, activity, evidence or payments. Existing campaigns ("Walk Together: 10K Steps", "Reward Sprint (testnet)") are not touched.

## Why you must run the money steps yourself

Creating and funding a live campaign moves testnet money. Standing instructions say no new live funding or transfers without your action, so the app is set up and rehearsed, and **you** press the buttons. A rehearsal of both campaigns (mock Fiber, isolated database, ordinary accounts, no hand-granted roles) passes in `backend/test/open-access.test.mjs`.

## The two campaigns (sized for your 1 CKB wallet balance)

Your wallet holds 1 CKB. Both campaigns together cost 0.8 CKB. Get more testnet CKB from the faucet if you want larger ones (the faucet now allows 50 CKB a day).

**A. "Quick Walk (fixed reward)"**
- Steps to reach: 300. Reward: 0.1 CKB each. Places: 4. Budget: 0.4 CKB.
- Window: starts today, ends tomorrow, claim deadline +3 days.
- Fair allocation: places are reserved as people join, so the 5th person is told "all places are taken" instead of walking for nothing.

**B. "Step Ladder (milestones)"**
- Cumulative milestones: [ACTIVITY TOTAL REDACTED] → 0.02 CKB, 200 → 0.03, 300 → 0.05 (0.10 CKB per person who finishes). Places: 4. Budget: 0.4 CKB.
- Shows incremental rewards: someone who walks [ACTIVITY TOTAL REDACTED] claims two milestones; the unused part returns to you when you close the campaign.

## Run order (about 40 minutes with 2-3 independent people)

1. **Independent people** install the current release, register themselves, allow Health Connect, and join your community (create one: Social → Communities → Create; share the invite).
2. They create a deposit and get testnet CKB from the faucet themselves (this also tests the faucet under real use).
3. You: Wallet → **Sponsor** → **Create a campaign** → create A, **Fund this campaign** from your wallet; create B the same way. Both turn "Active" at once.
4. They open Challenges → the campaign → **Join challenge**. (Check "places left" falls.)
5. They **walk**. [ACTIVITY TOTAL REDACTED] is about 3-4 minutes. Only steps after joining count.
6. They open the campaign → **Share Health Connect activity for test review**.
7. You: campaign → **Open evidence review** → open each submission → look at times and step counts → **Approve** (or **Reject** / **Request more evidence**).
8. They tap **Claim your reward** (A) or **Claim reached milestones to Walk Wallet** (B). Wallet shows the credit and a receipt (Wallet → transaction).
9. Someone withdraws to an external Fiber wallet (see limitation below).
10. After the end date you close the campaign (from your Wallet, the campaign shows a close/recover option once it has ended: check the wording on your build).

## Mark the people in Walk Admin

Users → open the person → **Change account group**: set genuine outsiders to *Independent external tester*, your own phones to *Founder / owner*, helpers to *Team member*. Analytics can then be filtered to independent people only. Do not label anyone independent unless they really are.

## What to record (honestly)

For each person: did they finish without asking you anything? Where did they hesitate? Their phone model. Save the Admin transaction pages (Money → Transactions) as evidence of what was a genuine Fiber payment (faucet deposits, external funding, withdrawals) and what was an internal ledger movement (wallet-funded campaigns, reward claims, which are bookkeeping inside Walk's custodial wallet until withdrawn).

## Known limitations to state, not hide

- **Withdrawal destination:** withdrawing needs a Fiber invoice from a wallet the person controls. Ordinary testers rarely have one. Practical options: (1) use the faucet node's invoice generator (only you can run it; fine for a demo), (2) a tester running their own Fiber testnet node, (3) document it as a limitation and show the withdrawal on your own node. Walk shows withdrawals honestly as "needs a Fiber invoice".
- Reward verification is human review by the sponsor; Walk does not prove steps were walked (see `EVIDENCE_POLICY.md`).
- Health Connect data can be edited by other apps; Walk records the source and flags manual entries but can't prove them.
