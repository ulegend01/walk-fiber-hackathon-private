# Assessment: paying milestone rewards directly over Fiber

**Decision: not before the feature freeze (15 Dec). Build it after the hackathon, using the plan below.** Today a milestone campaign can only pay into the Walk Wallet; the participant can then withdraw that balance to a Fiber invoice, which is a genuine Fiber payment but two steps. Fixed-reward campaigns already pay directly (genuine evidence: payment hash `0x6edf3fb1…ebbf0`, see `DIRECT_PAYOUT_EVIDENCE.md`). Adding a second payout path to the milestone ledger, days before the freeze, would risk the one area that must not break.

## Why milestones are wallet-only today
* **Different machinery.** A fixed reward is one claim row (`reward_claims`) with an invoice for exactly one amount. `createRewardClaim` (walk-service.mjs) parses the invoice, checks the amount equals the reward, stores the attempt BEFORE sending (`send_attempted`), and afterwards only looks the payment up, never re-sends.
* **A milestone claim is a bundle.** `wallet.claimMilestones` (wallet.mjs) pays whichever milestones are due: one or several, with a total that changes with the participant's steps. A Fiber invoice has a fixed amount, so the participant would have to guess the total first.
* **It is a pure ledger move.** Milestone claims write `milestone_claims` rows and a balanced ledger entry (campaign escrow → participant available) in one database transaction. That is atomic and cannot half-fail. A Fiber payment is not part of a database transaction and can be slow or unknown.
* **Reservations.** In "reserved-at-join" campaigns the participant's entitlement is reserved inside the campaign escrow; the claim consumes it and releases the rest for highest-only campaigns. Any direct payout has to consume the same reservation exactly once.

## What a safe direct milestone payout needs
1. **Preview the exact amount.** `GET /v1/challenges/:id/milestone-claim-preview` returns the milestones due and their total, with a short expiry. The participant creates an invoice for exactly that amount.
2. **One atomic reservation.** In a single transaction: insert the due `milestone_claims` rows with destination `fiber` and status `reserved`, move the amount from `campaign:…:escrow` to a new `claim:…:sending` account, store invoice, payment hash and `send_attempted=0`. A duplicate request or a second destination fails on `UNIQUE(challenge_id, idx, user_id)`, so a milestone can never be claimed to both the wallet and an invoice.
3. **Send once.** Mark `send_attempted=1` before calling Fiber (same pattern as withdrawals). After a crash or timeout the row is only looked up with `get_payment`, never sent again.
4. **Finish.** Success: move `sending` to external (the money has left) and mark rows `paid`. Definite failure only: reverse to escrow and release the rows. Unknown: stay reserved and keep looking (the 180 s "uncertain" display rule in `payment-state.mjs` applies).
5. **Highest-only.** The preview applies the same `claimableMilestones` rule as today (only the top reachable tier, only after the end or at the top milestone). The reservation release of lower tiers is done in the same transaction as for the wallet path.
6. **Several milestones together** are one payment of the total. **Later milestones** are a second claim with a second invoice. Cumulative campaigns could pay each milestone as it is approved if the participant keeps an invoice flow open; that is a product choice, not a safety need.
7. **Tests to write first:** double claim to both destinations; two simultaneous requests; crash after `send_attempted`; invoice amount mismatch; timeout then success; timeout then failure then retry; highest-only; reserved vs first-come campaigns; ledger sums to zero after every case. The existing `claims-regression.test.mjs` rig already has most of the fixtures.

## Effort and risk
About 2–3 focused days including tests; it touches `wallet.mjs`, `walk-service.mjs`, the claim screen and the admin money view. Risk is moderate because it changes the escrow/reservation path of every milestone campaign. Hence: after the hackathon.

## What judges can see today
* Fixed reward → external Fiber invoice, direct (done, genuine, hash recorded).
* Milestone reward → Walk Wallet (ledger) → withdrawal to a Fiber invoice (genuine Fiber payment on the second step; withdrawal hash `0x15d42dd0…d174` from the budget round).
