# Walk faucet: operating and replenishing

Testnet only. No purchases, no mainnet funds. Nothing here moves money by itself: every step that moves funds is yours to run.

## How money flows

- **Node A** (127.0.0.1:8227) is the faucet's *sending* node. The faucet pays invoices from it.
- **Node B** (127.0.0.1:8237) is *Walk's* node. Deposits and campaign funding arrive here; withdrawals leave from here.
- A faucet payment moves value across the A-B channel: Node A's local balance goes down, Node B's goes up. Walk's customers' balances are backed by Node B.
- A and B are one channel. A faucet request therefore needs: (1) Node A local balance above the reserve, and (2) Node B inbound room (its remote balance) at least as large as the request.

Current position when this was written: A local 395 / remote 4, B local 4 / remote 395. Reserve 100 CKB, budget 200 CKB.

## What Walk Admin tells you

- **Faucet page** shows budget left, usable liquidity (Node A local minus the reserve), requests, uncertain payments.
- **Overview** shows "Needs attention" when:
  - `faucet_liquidity`: usable funds are under two maximum requests, or the budget is nearly spent.
  - `walk_receiving_capacity`: Walk's node can receive less than 20 CKB more.
  - either node is not responding.
- The check runs about once a minute while the API runs.

## Procedure A: raise the budget (no money moves)

Use when budget is nearly used but liquidity is fine. Walk Admin, Faucet, raise "Total the faucet may give out". The page shows the effect before saving. Raising a limit needs your password.

## Procedure B: restore sending funds (Node A runs low)

1. Check Faucet page: usable liquidity. Do not lower the reserve to "make room": the reserve protects Node A's channel fees and your obligations.
2. Get more *testnet* CKB on-chain to Node A's funding address using the public CKB testnet faucet (the Nervos testnet faucet page; check its current per-claim and per-day limits, they change). Read Node A's address with the Fiber `node_info` RPC.
3. Either (a) open a **new channel** from Node A to Node B for the extra amount using Fiber's `open_channel` RPC (Node B must accept it), or (b) if the existing channel has been drained, close it cooperatively and open a larger one. Both take on-chain confirmations; wait until the channel is `ChannelReady`.
4. Confirm in Walk Admin, Advanced, that both nodes show the new capacity and the faucet check turns green.

Do this in a quiet period. Never close a channel while campaigns or withdrawals are in flight: look at Money, "Pending or uncertain payments" first. Do not change either node's identity or keys.

## Procedure C: rebalance without new funds

Value that testers withdraw from Walk (Node B to an external Fiber wallet paying an invoice **created on Node A**) flows B to A and restores Node A's local balance. When several testers withdraw back to the faucet node, the faucet refills itself. You can also pay a Node A invoice yourself from Node B only with money that is genuinely Walk's own surplus (never customers' balances). Check Money, "Backing liquidity" against "Total wallet liabilities" (it must stay "Covered") first.

## Protecting people's funds

- Customers' balances and campaign escrow are backed by Node B's local balance. Compare Money, "Backing liquidity" with "Total wallet liabilities" before any rebalancing (the page marks it Covered or Short). They must still cover each other after.
- The faucet reserve is on Node A only, so reserve and obligations are separate pots.
- The ledger sums to zero at all times; if Money shows a mismatch, stop and investigate before moving funds.

## When the faucet is empty

Visitors see a clear "Faucet is paused" message. Pause it yourself from Walk Admin (Faucet, Pause) when you will be away: nothing is lost; requests simply wait.
