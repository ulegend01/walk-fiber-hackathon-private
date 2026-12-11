# Walk money reconciliation (11 Dec 2026)

Result: **the 2.0 CKB difference is fully explained. It is not a missing-funds problem and not an accounting defect.** No adjustment, balance edit or artificial transaction was made. Everything below can be re-run read-only with `node --no-warnings tools/admin-e2e/reconcile-trace.mjs` (output saved in `artifacts/reconciliation-trace-2026-12-11.txt`).

## Should the two numbers match?
No. The wallet ledger records what Walk **owes** (user balances, pending withdrawals, campaign escrow). Node B's channel balance is what Walk **holds**. They must satisfy *held ≥ owed*, and anything above that is Walk's own operational liquidity. `wallet.mjs → reconcile()` already works this way and reports the difference as `operationalLiquidityShannons`.

## The figures (channel A↔B, total 399 CKB)
| Item | CKB |
|---|---|
| Node B local balance (what Walk holds; the only amount Walk can send) | 33.2250 |
| Obligations in the ledger: user available balances | 24.0498 |
| Obligations: pending withdrawals (reserved) | 0.0000 |
| Obligations: campaign escrow (includes participant reservations; reservations are not added again) | 7.1752 |
| **Total obligations** | **31.2250** |
| **Platform-owned operational liquidity (held − owed)** | **2.0000** |
| Node B remote balance (the peer's money; Walk's inbound capacity, not an asset) | 365.7750 |

Node B started the channel with a local balance of 0, so its balance is exactly (all payments received from A) − (all payments sent to A) = 36.325 − 3.100 = 33.225. The node's own payment history therefore matches its channel balance to the shannon.

## What the 2.0 CKB is
Walk's ledger began with the wallet feature. Four payments on the channel happened before or outside it:

| Date (UTC) | Direction | CKB | What it was | In ledger |
|---|---|---|---|---|
| 6 Dec | A→B | 1.0 | First genuine Fiber proof payment (`0x8a5b…539b`, FIBER_TESTNET_PAYMENT_PROOF.md) | no |
| 7 Dec | A→B | 1.0 | Funding of an early sponsor-challenge test (`0x0cb0…6fdd`, DEVLOG); that test challenge no longer exists in the database | no |
| 8 Dec | A→B | 1.0 | Funding of legacy campaign "Walk Together" (direct invoice, before the wallet) | no |
| 9 Dec | B→A | 1.0 | The legacy Walk Together reward paid directly to its winner | no |

The Walk Together funding and its payout cancel (+1.0 −1.0). What remains is **2.0 CKB from the two early test payments, which belong to Walk (the platform) and are owed to nobody.** Net unledgered = +3.0 − 1.0 = +2.0, which is the difference. The legacy "Reward Sprint" campaign (9 Dec) was funded and later moved into the ledger by the wallet claim, so it is counted.

A failed payment on 9 Dec 17:45 (`0xe918…`, B→A) never moved money; it is the first attempt at the Reward Sprint payout, which was then settled as a wallet credit instead.

## Before and after the budget round
The difference was 2.0 CKB before the 10 CKB test budget round and is 2.0 CKB now. The round moved both sides by identical amounts (3.0 in, 1.0 out, 0.1 reward out), so the test budget neither created nor removed any difference.

## Other checks done
* Ledger is zero-sum (every entry pair nets to 0), no negative account, no pending withdrawal, no uncertain claim, no pending deposit credited twice.
* Pending unpaid invoices are not counted as assets (the trace only counts payments with status Success whose invoice is Paid).
* Directional liquidity: Walk can send at most 33.225 CKB total (Node B local) and receive up to 365.775 CKB. Obligations are 31.225 CKB, so only 2.0 CKB of that outbound capacity is Walk's own; all the rest is committed to users and campaigns.
* The Gentle walk station budget field says 5.3252 CKB while the ledger funding entry is 5.3250 CKB (0.0002 difference). I left the live campaign untouched; it affects nothing paid so far and should be tidied after the hackathon.

## Safeguards that stay in place
Money movement pauses automatically when the ledger is unbalanced, an account is negative, or Node B local < obligations (`wallet.mjs`, `assertSafe…`). None of these conditions is true.

## Recommendation (not done, needs no money)
Show "Platform-owned liquidity 2.0 CKB" explicitly in Walk Admin's Money view, and write a one-line note on it. The number is already computed; only the label is missing.
