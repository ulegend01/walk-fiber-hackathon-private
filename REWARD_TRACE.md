# Where your original 1 testnet CKB is (read-only trace, 2026-12-09)

Method: read-only JSON-RPC (`node_info`, `list_channels`, `get_invoice`, `get_payment`) on the two local Fiber nodes plus the Walk database. Nothing was sent, opened, closed or changed. The settlement evidence in `FIBER_TESTNET_PAYMENT_PROOF.md` is untouched.

## What happened
| Role in the demo | Fiber node | Where it runs |
|---|---|---|
| Sponsor payer, and the **receiver of your reward** ("stands in for the participant's own wallet") | **Node A**, pubkey `03dfa39f…2d1819`, RPC `127.0.0.1:8227`, P2P `0.0.0.0:8228` | This PC |
| Walk's backend payer/receiver | **Node B**, pubkey `02309d35…498503`, RPC `127.0.0.1:8237` | This PC |

1. The sponsor funding (1 CKB) went Node A to Node B.
2. The reward payout (1 CKB, hash `0xdc11d14d…66fd9f`) went Node B to **Node A**. The invoice was created on Node A during development, not by you.
3. Node A is therefore both the sponsor and the reward receiver. No new money reached an independent person: the 1 CKB went from Node A to Node B and back to Node A.

## Where it is now
- One private channel `0xf6f573c9…`, `ChannelReady`. **Node A local 397 CKB, Node B local 2 CKB** (channel total 399). This matches the payment records exactly: no later movement.
- The reward invoice on Node A: `Paid`, 1 CKB, `Fibt`. The payer's `get_payment` on Node B: `Success`, fee 0.
- The 1 CKB is a **channel balance** inside Node A, pooled with Node A's other 396 CKB. There is no separate participant balance, no on-chain cell for it, and no ledger entry in Walk beyond the `paid` claim and receipt.

## Who controls it
Whoever controls Node A's key files and RPC on this PC. That is the machine you own, operated during development through my sessions. **You have no wallet screen, no key backup and no way to spend it from the app.** The honest summary: the reward is real settlement of testnet tokens, but it is not yet "your money in your wallet".

## How it could become accessible
- Node A can pay any Fiber testnet invoice, so once you have a receiving wallet it can send you the 1 CKB. Cost: Node A's local balance drops by 1 CKB; no channel change.
- Moving it on-chain would require closing the channel, which would also remove Node B's payer liquidity and end the Walk demo infrastructure. Not recommended.
- This transfer needs your authorisation and a receiving destination first. I have not made one and will not, to avoid paying the same entitlement twice.

## Related observation (not changed)
Node A's P2P port listens on `0.0.0.0:8228` (all interfaces). RPC is loopback-only. Whether this is reachable from outside depends on your router and Windows Firewall; I did not test it. Binding it to loopback would be safer if no external peer needs it.
