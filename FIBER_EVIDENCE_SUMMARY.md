# Fiber testnet reward evidence

## Payment and reward receipt

- **Direct payment:** 0.1 CKB over an existing CKB testnet Fiber channel, from project Node B to a Node A invoice.
- **Payment hash:** `0x6edf3fb1bcb76d99ab8d7d6993c7e08f236c0c724c1688c64bdbf988348ebbf0`
- **Sender confirmation:** Node B reported `Success` for this payment hash.
- **Receiver confirmation:** Node A marked the matching invoice `Paid`.
- **Walk receipt:** the reward claim receipt records the same hash and paid state.

These three states reconcile to one genuine off-chain Fiber payment. It is not an on-chain CKB transaction and therefore has no L1 transaction hash. The raw node RPC payloads and invoice are retained locally for operator reconciliation and are not included in this sanitized package.

## Challenge, activity, review, and claim chain

1. **Challenge budget:** a sponsored challenge had a 0.2 CKB budget reserved from the sponsor's Walk Wallet in the persistent Walk ledger.
2. **Funding distinction:** the Wallet balance originated from genuine testnet deposits, but reserving the campaign budget was an internal ledger operation. It was not itself a Fiber payment. The actual 0.1 CKB reward transfer is the direct Fiber payment above.
3. **Participation and activity:** the participant joined and submitted genuine device-recorded Health Connect evidence. Server-side source, overlap/replay, and eligibility checks ran before approval. Private activity records and screenshots are withheld.
4. **Human review:** a separate human sponsor review approved the evidence. The owner-operated demonstration accounts were assisted/controlled; it was not an independent-user cohort.
5. **Claim and payout:** the eligible fixed reward was claimed once; the claim path created the exact-amount testnet invoice, sent 0.1 CKB, and attached the paid Fiber hash to the Walk receipt.
6. **Reconciliation:** the campaign paid amount, receipt, Fiber sender/receiver states, and ledger entries reconcile. The campaign escrow debit and `external:fiber` credit record the external payout; the earlier sponsor reservation and milestone Wallet credits are internal accounting.

## Budget and controls

- Node B reported 33.225 CKB local channel capacity and the Walk ledger recorded 31.225 CKB in obligations. The 2.000 CKB difference is platform-owned operational liquidity, not a missing user payment. Remote channel capacity is not a Walk asset.
- Claim controls include eligibility and approved evidence, exact amount/network matching, unique claim state, payment status, idempotent reconciliation, and duplicate/replay prevention. No additional payout was sent for this evidence package.
- Milestone rewards credited to an internal Wallet are not direct Fiber payouts. Direct milestone-to-invoice payout remains unimplemented.

## Evidence limits

The evidence chain is reconciled across Walk, Node B, Node A, and the receipt, but the sanitized package intentionally withholds raw RPC/invoice payloads and private health evidence. The payment is off-chain Fiber testnet traffic, not an L1 transaction. Both nodes are project-operated, and the sponsor/participant accounts were owner-controlled or assisted. Health Connect source validation and human review do not cryptographically prove physical movement. Testnet CKB has no real monetary value.
