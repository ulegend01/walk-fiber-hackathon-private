# Testnet testing budget, round 1 (proposal for one approval)

**Cap: 10 CKB of testnet funds, gross.** Mainnet is never touched. Existing campaigns, the owner's existing wallet balance (22.2 CKB, of which 6.1 is committed to campaigns) and the Gentle walk station campaign are not used or changed. Every destination is a node or ledger we already own.

Liquidity checked 2026-12-11 (read-only): channel A to B is ChannelReady; Node A (faucet payer) has 367.7 CKB outbound, Node B (Walk backing) has 31.3 CKB outbound toward A. Nothing here needs more.

| # | Test | Real Fiber? | Amount | Destination | Evidence kept |
|---|------|-------------|--------|-------------|---------------|
| 1 | Faucet deposit, request one | Yes (Node A pays a deposit invoice on Node B) | 1.5 CKB | Walk wallet of a new test sponsor account | payment hash, deposit row, ledger entries |
| 2 | Faucet deposit, second request plus a repeat on the same invoice (duplicate must not pay twice) | Yes (once) | 1.5 CKB | same wallet | hashes; proof only one credit |
| 3 | Fund one new test campaign from that wallet (fixed reward and 3 milestones, 100-[ACTIVITY TOTAL REDACTED], 3 places) | No, internal ledger reservation | 1.0 CKB | campaign reserve | ledger entries |
[PERSONAL ACTIVITY DETAILS REMOVED]
| 5 | Direct Fiber payout: withdraw the claimed reward from the wallet to a Fiber invoice created on Node A | **Yes (Node B pays Node A)** | 1.0 CKB, taken from the test sponsor wallet (the owner's existing balance is not used) | Node A (ours) | payment hash both sides |
| 6 | Second small campaign funded then cancelled; check refund to wallet and no double refund | No, internal | 1.0 CKB | returns to sponsor wallet | ledger |
| 7 | Regression reserve (retry after a failure, expired invoice) | Yes if needed | up to 2.0 CKB | same | hashes |
| | **Gross total** | | **at most 10 CKB** | | |

Net consumption is close to zero: funds stay inside Walk's ledger or return to Node A (our faucet payer). Real cost is channel fees only.

## Rules I will follow
* Stop immediately if the running total would pass 10 CKB. Each step records amount, hash, balance before and after.
* The test sponsor is a clearly labelled synthetic account (never counted as an independent user). The participant is the owner's real account walking for real; no synthetic Health Connect data is imported into the owner's history.
* In the app the consumer confirmation steps (e.g. withdrawal preview and confirm) are not bypassed; steps that must be tapped on the phone are listed in `OWNER_CHECKLIST.md`.
* No change to sponsor allowances, caps, or existing campaigns.

## Not possible inside 10 CKB
An **independently operated receiving node**: a new Fiber channel needs on-chain funding well above 10 CKB (the working channel was funded with 499 + 100 CKB), plus a machine other than this PC. Left as an option for a separate approval; the Node A receiving test above is genuine Fiber settlement but both ends are ours.
