# Reward Sprint (development, testnet only) — prepared, NOT created, NOT funded

A sponsored challenge with a **[ACTIVITY GOAL VALUE REDACTED] target** that must be completed **within 60 minutes of joining**. It exercises: sponsor creation, joining, new genuine activity, evidence submission, automated policy checks, human review, eligibility, claim, settlement, receipt, and duplicate-claim prevention.

## What exists
- `windowMinutes` on sponsored challenges (migration adds `window_minutes`). Activity that ends after `joined_at + window` is refused at submission, and the review screen shows a hard check "Within 60 minutes of joining".
- Sponsor dashboard (`GET /v1/sponsor/dashboard`, app screen *Sponsor dashboard*): allowance, required funding, reserved, paid, remaining, participants, evidence states, claims and settlement receipts.
- Automated lifecycle test on the **mock network** (`REWARD SPRINT (isolated, mock network)`): passes. No live node, invoice or channel was touched.
- No Reward Sprint challenge row exists in the live database, and the original funded challenge and its paid claim are unchanged.

## Exact figures to decide (testnet only)
| Item | Value |
|---|---|
| Budget (sponsor pays to Walk's node) | **100,000,000 shannons = 1 CKB** (one finisher) |
| Reward per finisher | **100,000,000 shannons = 1 CKB** (matches the first challenge) |
| Target / window | [ACTIVITY TOTAL REDACTED] within 60 minutes of joining; dates the same day |
| Sponsor allowance (host-set cap) | **100,000,000 shannons, already 100% allocated to the first challenge** |

**Blocker:** creating the sprint needs the host to raise the sponsor cap (`budget_cap_shannons`) by at least 1 CKB (to ≥ 200,000,000). I will not change the cap without your approval.

## Existing channel implications (read-only `node_info` / `list_channels` on Walk's node, nothing changed)
- Walk's node is Fiber **0.11.0-rc2** with one private channel in `ChannelReady`: about **2 CKB local (outbound) and 397 CKB remote (inbound)**.
- Funding: the sponsor's payment of 1 CKB arrives as inbound capacity, which is plentiful, and raises the local balance to about 3 CKB.
- Payout: sending 1 CKB to the participant is bounded by the local balance, so it is covered only after the funding payment is received. There is no headroom for a second 1 CKB finisher beyond that, which is why the budget is sized to one reward.
- I did not inspect which peer the channel is with or whether it can route to a participant's node; the first payout already proved that route for the earlier participant.

## Receiving-wallet requirements for the participant
1. A Fiber node or wallet the participant controls, on **testnet** (`fibt` invoices), reachable from Walk's payer node by an existing channel path.
2. An invoice for **exactly 100,000,000 shannons** with a valid payment hash, created by the participant, pasted into the claim screen. Walk never holds their keys or balance.
3. Inbound liquidity on the participant's side for 1 CKB (see `WALLET_RESEARCH.md`; no consumer wallet exists that makes this automatic yet).

## Needs your approval before anything live
1. Raise the sponsor cap by ≥ 1 CKB.
2. Create the Reward Sprint (this issues one funding invoice on Walk's node, and allocates 1 CKB of allowance).
3. A sponsor payment of 1 CKB to that invoice and a participant invoice for 1 CKB.

## Pre-funding report (2026-12-09, evening). No funding has been initiated.
| Item | Value |
|---|---|
| Sponsor | `[ACCOUNT IDENTIFIER REDACTED]` (role sponsor, wallet allowlisted) |
| Participant | `[ACCOUNT IDENTIFIER REDACTED]` (wallet allowlisted; must be added to the demo policy allowlist with the new challenge id before the sprint) |
| Reviewer | `[ACCOUNT IDENTIFIER REDACTED]` |
| Rules | [ACTIVITY TOTAL REDACTED], 60-minute window from joining, reward 1 CKB, budget 1 CKB, one participant |
| Sponsor cap now | 1 CKB, fully allocated (0 available). `raise-cap-reward-sprint` raises it to exactly **2 CKB**, once, upward-only, audited. Remaining after raise and sprint allocation: 0 |
| Funding destination | A new unique invoice created on **Node B** (Walk's node) for exactly 100,000,000 shannons, `Fibt`, 24-hour expiry |
| Payer options | (a) Node A pays the invoice directly: a genuine Fiber payment. (b) Deposit into [ACCOUNT IDENTIFIER REDACTED]'s wallet, then "Pay from Walk Wallet": the funding step is then an internal ledger entry |
| Liquidity | Node A outbound 397 CKB. Node B inbound 397 CKB (can receive), outbound 2 CKB (before any return of the original reward) |
| Expected fee | 0 (direct channel) |
| Committed elsewhere | No. The earlier 1 CKB campaign is fully paid, reserved 0 |
| Payout | [ACCOUNT IDENTIFIER REDACTED] claims into the wallet (internal entry, no hash), then withdraws 1 CKB to a Fiber invoice from Node A: a genuine Fiber payment from Node B. Needs Node B outbound at least 1 CKB: available |

Sequence after approval: raise cap, create sprint, fund (you confirm the exact invoice and payer), add policy allowlist entry and restart, [ACCOUNT IDENTIFIER REDACTED] joins, walks [ACTIVITY TOTAL REDACTED] in 60 minutes, evidence assessment, human review, claim into wallet, duplicate-claim attempt, withdrawal (you confirm the exact invoice).

## Execution record (2026-12-09, real devices and live testnet)

| Step | Result | Evidence |
|---|---|---|
| Original reward recovery | 1 CKB, Node A to Node B deposit invoice, credited to [ACCOUNT IDENTIFIER REDACTED]'s wallet, labelled "Recovered reward" | invoice hash `0x4a2ce969…064a`; ledger `deposit` txn 16:01Z |
| Sprint funding | 1 CKB over Fiber, fee 0, campaign active/confirmed | payment hash `0xdcae1f98891679c9e9f30bd4289c58f8cce232578a8b1775d55f5b36aa48eddc` |
| Joined | [ACCOUNT IDENTIFIER REDACTED] at 16:27:20Z | `challenge_participations` |
| Evidence | [ACTIVITY TOTAL REDACTED] submitted 17:40:18Z (evd_16defa41…) after three server-side corrections (join time returned to the app, pre-join and post-window entries excluded, claim retry) | phone screenshots |
| Human review | approved by [ACCOUNT IDENTIFIER REDACTED] on the device 17:43:40Z | `reviewed_at` |
| First claim attempt | external invoice = the wallet's own deposit invoice. Fiber refused (`allow_self_payment is not enabled`); no money moved. Claim `clm_51b5c174…` was stuck at "paying" until definitive-failure handling was added, then marked failed with the reservation released | Node B `get_payment` Failed, fee 0 |
| Wallet claim | `clm_7394dbde…` paid 17:58:46Z, internal credit (no Fiber hash, by design) | ledger: escrow 0, [ACCOUNT IDENTIFIER REDACTED] available 2 CKB, external:fiber -2 CKB |

Internal credits are custodial ledger entries and are never presented as blockchain settlement.

## Withdrawal execution record (2026-12-09)
Owner confirmed in chat. Executed through `WalkWallet.requestWithdrawal` (not by hand): 1 CKB from [ACCOUNT IDENTIFIER REDACTED]'s Walk Wallet to a fresh Node A invoice
(payment hash `0x1b1f3e17…3d37484a`, expiry 22:01 UTC, testnet). Node B payment `Success`, fee 0; Node A invoice `Paid`; withdrawal row `paid` at 20:10:08Z
(first read `uncertain`, settled by the lookup-only worker within seconds); ledger: available 1 CKB, withdrawing 0, external:fiber -1 CKB, escrow 0, one `withdrawal_paid` txn.
Channels: A 396/3, B 3/396 CKB. Node A is our own controlled demo node: this proves genuine external Fiber settlement, not an independent third-party receiver.
