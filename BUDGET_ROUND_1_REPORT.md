# Testnet budget round 1: what was spent and what is proven (2026-12-11)

[PERSONAL ACTIVITY DETAILS REMOVED]

| # | Step | Genuine Fiber? | Amount | Result |
|---|------|----------------|--------|--------|
| 1 | Faucet deposit 1 | **Yes**, Node A to Node B | 1.5 CKB | Settled in 1.6 s; payment hash `0xe6273254d94600405dc7c7a3fbc808b416a0c4edf242d067dbd5a6179c47b2e4`; wallet credited 1.5 |
| 1b | Duplicate request on the same invoice | n/a | 0 | Returned the same request id with `idempotent: true`; no second payment; balance unchanged |
| 2 | Faucet deposit 2 | **Yes** | 1.5 CKB | Payment hash `0x42bb62fe7d14472a4fb6fe4feaf46a3678d76f5b48e6fa4befec48dab928c672`; credited. An immediate second request was refused by the rate limit (HTTP 429) |
| 3 | Fund campaign "Round test: [ACTIVITY GOAL VALUE REDACTED] ladder" (3 milestones 100/200/[ACTIVITY TOTAL REDACTED] = 0.05/0.1/0.15 CKB, 3 places) from the wallet | No (internal ledger) | 1.0 CKB | Wallet 3.0 to 2.0; escrow 1.0 |
| 6 | Fund campaign "Round test: refund check", then cancel before start | No (internal) | 1.0 CKB | Funded then cancelled: wallet returned 1.0; a second cancel attempt was refused (409); closing a funded campaign before its claim deadline was also refused (409, correct) |
| 5 | Withdraw 1.0 CKB to an invoice created on Node A (an independent node from Walk's Node B, though both are ours) | **Yes**, Node B to Node A | 1.0 CKB | Node A invoice status `Paid`; payment hash `0x15d42dd0f94aed5cffcdae5425182ff97cd5b6bba1083294778fcb1cc213d174`; wallet 2.0 to 1.0 |
| 4 | Owner joins the ladder campaign in the app | No | 0 | Joined on the phone (detail page showed reward pool, per-person maximum, places left, dates and next milestone correctly) |
| 4b | Walk, submit evidence, sponsor review, claim | pending | up to 0.3 CKB | **Waiting for the owner to walk 100+ steps after joining** |
| 5b | **Direct claim to an external invoice** (separate from wallet claim) | pending | 0.05 to 0.3 CKB | Needs step 4b |

**Gross moved so far:** Fiber payments 3.0 (deposits) + 1.0 (withdrawal) = 4.0 CKB; internal ledger movements 1.0 (kept in escrow) + 1.0 (returned). Counting every funded amount once: 6.0 CKB of the 10 CKB cap. Net funds left in the system: sponsor wallet 1.0, ladder escrow 1.0. Fees: 0 charged to the user.

## Reconciliation
* Ledger: sums to exactly zero (double entry holds), 46 entries.
* Fiber channel A to B after the round: Node B local balance 33.325 CKB; Node A local 365.675 CKB; channel total 399.0 CKB unchanged. Node B moved from 31.325 (before) to 33.325, which equals +3.0 deposits −1.0 withdrawal.
* Ledger holdings (users plus campaign escrows) total 31.325 CKB. **Node B holds 2.0 CKB more than the ledger accounts for. The same 2.0 difference existed before this round (31.325 against 29.325).** I have not found the cause; likely older direct-invoice campaigns (Walk Together and Reward Sprint were each funded with 1 CKB by invoice and paid out outside the wallet ledger). This is an **open reconciliation item**, not explained by this round and not a loss; it should be traced before any claim that the wallet is fully reconciled.
* Restore rehearsal: a backup copy opened, passed `integrity_check`, and had the expected users; the live ledger also sums to zero.

## Findings
* A withdrawal first answers with status "uncertain" and the note "The payment result is not known yet" even when it completes within seconds. It reads as a failure. Worth showing "Sending…" instead.
* Closing a funded campaign is correctly blocked until the claim deadline; cancelling before it starts refunds in full.

## Update: first real participant journey (2026-12-11, evening)
[PERSONAL ACTIVITY DETAILS REMOVED]
* **Reward claim:** the app showed "Reached, ready to claim 0.05 CKB"; one tap on "Claim reached milestones to Walk Wallet" credited it; the page then showed "already claimed 0.05 CKB", "1 of 3 participants rewarded". The screen states the credit is an internal Walk Wallet entry. This is **not** a Fiber payment.
* **Finding:** milestone campaigns only offer a claim to the Walk Wallet; the claim to an external invoice exists only for fixed-reward campaigns. So the direct external payout needs a fixed-reward campaign. I created and funded one ("Round test: fixed reward [ACTIVITY TOTAL REDACTED]", 0.1 CKB per person, 2 places, 0.2 CKB from the sponsor wallet) and the owner joined it. Budget counted: 6.2 of 10 CKB.
* **Pending:** owner walks 100+ steps, submits, sponsor approves, owner claims to an invoice on Node A for 0.1 CKB (the direct Fiber payout).
* **Small findings:** after submitting, the campaign page still says "Recorded on this phone since you joined: [ACTIVITY TOTAL REDACTED]" (it counts unreviewed steps only); the page was otherwise clear about progress, reward and next milestone.

## Update: genuine direct reward payout to an external Fiber invoice (2026-12-11, 17:11 UTC)
[PERSONAL ACTIVITY DETAILS REMOVED]
* In the app (claim screen, "Claim to an external wallet instead") the invoice for exactly 0.1 CKB, created on independent-side Fiber Node A, was entered and "Claim reward" tapped.
* Walk showed "Reward sending", then "Reward paid · 0.1 CKB · Paid 11 Dec". Node A's own invoice status: **Paid**. Claim record `clm_cdde2eaa-0c7b-4a2a-ab45-e36dbb1fbadb`, status paid, 25 s from request to paid.
* **Payment hash (receipt): `0x6edf3fb1bcb76d99ab8d7d6993c7e08f236c0c724c1688c64bdbf988348ebbf0`**, 0.1 CKB, Walk's Node B to Node A. This is a genuine Fiber payment.
* Honest limits: Node A is also run by the owner on the same laptop, so it is a separate Fiber node, not an independent person's wallet. The sponsor is a synthetic test account.
* Budget counted: 6.3 of 10 CKB gross.
* **Bugs found:** (1) an invoice with a mistyped character produced "Internal server error"; the live API leaks a Fiber checksum error. Fixed in code (clear message), **not yet deployed** (needs the safe restart). (2) The paste field is easy to corrupt through the keyboard automation I used; real paste/scan uses the clipboard or QR so this is a test-tool artefact, not an app fault.

## Final accounting (2026-12-11 night)
Gross counted 6.3 CKB: deposits 3.0 (genuine), withdrawal 1.0 (genuine), campaigns funded from the wallet 1.0 + 1.0 + 0.2 (internal ledger; the 1.0 refund campaign was returned in full), direct payout 0.1 (genuine). Remaining allowance 3.7 CKB. Genuine Fiber movement in the round: 3.0 in, 1.1 out. Reconciliation after the round: `RECONCILIATION_REPORT.md`.
