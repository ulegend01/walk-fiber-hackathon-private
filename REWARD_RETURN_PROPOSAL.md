# Proposal: make the original 1 CKB reward spendable from [ACCOUNT IDENTIFIER REDACTED]'s Walk Wallet

Status: **proposal only. Nothing has been sent, created or credited.** It needs your explicit go-ahead.

## Facts (read-only, 2026-12-09)
| Item | Value |
|---|---|
| Original claim | `clm_b4e84714…` for **[ACCOUNT IDENTIFIER REDACTED]**, 100,000,000 shannons (1 CKB), `paid` 2026-12-09T08:22Z |
| Original Fiber payment | Node B to Node A, hash `0xdc11d14d…66fd9f`, fee 0. Evidence in `FIBER_TESTNET_PAYMENT_PROOF.md`, left untouched |
| Campaign | `chl_bf0c9aab…`, budget 1 CKB, paid 1 CKB, reserved 0. It is fully spent and will not be charged again |
| Node A (the node that received the reward; the owner's own node) | channel local **397 CKB**, remote 2 CKB |
| Node B (Walk's backend node; **it backs the wallet ledger**) | channel local **2 CKB** (outbound), remote 397 CKB (inbound) |
| Wallet ledger today | empty: liabilities 0 |

Who holds the 1 CKB now: Node A, which you control. Walk's ledger holds nothing for [ACCOUNT IDENTIFIER REDACTED].

## Why a plain credit would be wrong
Crediting [ACCOUNT IDENTIFIER REDACTED] 1 CKB with no transfer would put 1 CKB of Walk liability on Node B while the same 1 CKB still sits in Node A. Node B's 2 CKB would cover it numerically, but those are Walk's operating funds, not [ACCOUNT IDENTIFIER REDACTED]'s reward, and the reward would exist twice (once in A, once in the wallet). It would also be a database credit with no genuine movement behind it.

## Proposed transaction (one payment)
1. Operator command `npm run backend:wallet-admin -- prepare-return clm_b4e84714-4908-4ac2-8978-8845f7d1e43f` creates **one invoice on Node B**: exactly **100,000,000 shannons, currency Fibt**, linked to the original claim (unique per claim, so it can be prepared only once). Creating an invoice moves no money.
2. **Node A pays that invoice** (Node A to Node B over the existing direct channel).
   - Amount: 1 CKB. Expected fee: 0 (direct channel; the original payment also had fee 0).
   - Effect on channel: Node A local 397 to **396 CKB**; Node B local 2 to **3 CKB**. No channel opened or closed. No on-chain transaction. No new peer.
3. Walk's deposit check confirms the invoice is `Paid` on Node B and, **once**, credits [ACCOUNT IDENTIFIER REDACTED] +1 CKB (idempotency key = payment hash).
4. Result: [ACCOUNT IDENTIFIER REDACTED] available 1 CKB; liabilities 1 CKB; Node B backing 3 CKB; operational liquidity 2 CKB; outbound available 3 CKB. The wallet shows the transaction with both the new payment hash and the original reward's hash.

Unchanged by this: the original claim row, its receipt, the original payment evidence, the campaign's paid amount, the sponsor allowance.

## Implications
- Node A has 1 CKB less and Node B 1 CKB more. Both are yours, so your total is unchanged. The 1 CKB becomes a wallet balance instead of sitting in Node A.
- Walk (custodial) then holds that 1 CKB for [ACCOUNT IDENTIFIER REDACTED]. Withdrawal back to any Fiber testnet invoice is possible while Node B has outbound liquidity.
- Never done twice: the claim-linked invoice is unique, the credit is idempotent, and the audit trail records `wallet.reward_return_prepared` and `wallet.deposit_credited`.

## To approve
Reply "approve reward return" and I will (a) run step 1, (b) show you the invoice, and (c) pay it from Node A only on your confirmation of the exact invoice. Or choose to leave the 1 CKB in Node A.
