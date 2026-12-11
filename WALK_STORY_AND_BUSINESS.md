# Why Walk exists, who it is for, and how it could earn

Claims are limited to what exists today. Walk is an alpha on a test network with no independent users yet.

## The problem
Step challenges fade after a couple of weeks. When a sponsor, club, employer or neighbourhood group wants to reward walking, they have to run spreadsheets, judge evidence by hand, and pay people one by one. Small rewards (cents to a few dollars) are too expensive to send through ordinary payment rails, so most groups give nothing, or give opaque points.

## What Walk is
An Android app that reads steps from Health Connect and gives a person a clear daily picture (goal, streak, best day, week, achievements), a social layer (friends, communities with shared step totals, community challenges), and optionally sponsor-funded campaigns where reaching a step milestone pays a small reward.

## Why people would keep using it without rewards
The core product has no payment in it: your steps, streaks, records and achievements, friends and community totals, and challenges with friends. Rewards are an extra for people who join a sponsored campaign. We have no evidence yet about retention; this is a hypothesis to test with independent users (`PRODUCT_VALIDATION_PLAN.md`).

## Customers and sponsors (hypotheses, not customers)
Local clubs and charities running walking events; community and neighbourhood groups; small employers and wellness programmes; local businesses sponsoring a walking week; event organisers. None has been contacted or signed up.

## Possible revenue (not charging anything today)
A small platform fee on campaign funding; paid organiser tools (reports, branding, review automation); sponsor impact reports. Free for walkers. No revenue exists or is claimed.

## Where Fiber is genuinely used
* Faucet payments from Fiber Node A into deposit invoices on Node B (real Fiber testnet payments).
* Wallet deposits and campaign funding paid by invoice.
* Withdrawals from the Walk Wallet to a Fiber invoice, and direct claims to an external invoice.
Why Fiber: rewards of a few cents to a few CKB, paid often and conditionally, need cheap, fast, small payments. Channel payments avoid a chain transaction per payout, which is what makes micro-rewards practical. Evidence from this project: see `FIBER_TESTNET_PAYMENT_PROOF.md` and `BUDGET_ROUND_1_REPORT.md`.

## Where internal ledger accounting is used (not Fiber)
Moving funds from a user's Walk Wallet into a campaign escrow, milestone credits into a participant's Walk Wallet, and refunds are double-entry rows in Walk's database. They are not Fiber payments and are never labelled as such. The wallet total is reconciled against Node B's channel balance.

## Current architecture: custodial testnet
Walk holds the wallet balances; users hold claims on them. Node B holds the backing liquidity on the operator's PC. This is a deliberate testnet simplification, not a production design.

## Path to user-controlled wallets
Keep the custodial ledger for the hackathon. Next steps, in order: let users claim and withdraw directly to their own Fiber node or wallet (already supported by invoice); a hosted Fiber light-service or LSP so ordinary users can receive without running a node; user-controlled wallets; stablecoin rewards through Fiber's UDT support. None is built; none is claimed.

## Security and verification limits
Activity is verified by human review of Health Connect evidence plus rule checks and risk indicators. It does not prove physical walking (`EVIDENCE_AUDIT.md`). Hosted on one laptop; no independent security review; admin is loopback-only.
