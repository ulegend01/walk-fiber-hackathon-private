# Fiber testnet reward evidence

## Verified payment

- **Amount:** 0.1 CKB on CKB testnet.
- **Direction:** Walk Node B to a Node A invoice over the existing Fiber channel.
- **Payment hash:** `0x6edf3fb1bcb76d99ab8d7d6993c7e08f236c0c724c1688c64bdbf988348ebbf0`
- **Sender and receiver:** Node B reported `Success`; Node A reported the matching invoice `Paid`.
- **Receipt:** the Walk claim receipt carries the same payment hash and paid state.

## What was funded and reviewed

A fixed-reward walking challenge had a 0.2 CKB budget. Sponsor Wallet funding reserved 0.2 CKB in Walk's internal ledger; that reservation is **not** a Fiber payment. The sponsor's testnet Wallet balance came from genuine testnet deposits. The participant submitted automatically recorded Health Connect activity, and a human sponsor reviewer approved the evidence after the server checks passed. Personal activity totals and raw screenshots are withheld from this sanitized repository.

The approved fixed claim created an invoice on Node A and sent exactly 0.1 CKB from Node B. The claim receipt, Fiber node states, campaign paid amount and ledger entry reconcile. The external payment entry debits campaign escrow and credits `external:fiber`; internal campaign reservations and milestone Wallet credits remain ledger operations, not Fiber transfers.

## Accounting and controls

The read-only reconciliation found 33.225 CKB local channel capacity at Node B and 31.225 CKB in ledger obligations. The 2.000 CKB difference is platform-owned operational liquidity from earlier test payments, not user funds and not a missing transaction. Remote channel capacity is not a Walk asset.

The claim path checks campaign eligibility, approved evidence, exact invoice amount/network, claim uniqueness, payment status and idempotent reconciliation. Existing automated tests cover claim, replay and accounting safeguards; no second payout was generated for this package. A milestone claim credited to the internal Wallet is not a direct Fiber payout; direct milestone-to-invoice payout remains unimplemented.

## Evidence limits

This is a genuine Fiber testnet payment, but both nodes are operated by the project owner. The sponsor account was synthetic and the participant/reviewer flow was owner-controlled or assisted. Human review and Health Connect source checks do not prove physical movement cryptographically. No production/mainnet value, independent third-party wallet or independent-user adoption is claimed.