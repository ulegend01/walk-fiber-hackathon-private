# Fiber integration

Walk uses the CKB Fiber Network to pay a challenge reward directly from the sponsor-funded pool to a participant's invoice.

## Deployment on the demo host

- Two Fiber nodes (v0.11.0-rc2) on testnet: **Node B** (RPC `127.0.0.1:8237`) is the backend's payer; **Node A** (RPC `127.0.0.1:8227`) stands in for a participant's own wallet.
- They share one `ChannelReady` channel (`0xf6f573c940361ce1615dd5bd4c915cbaeb8f8b278a00fa5264f1b78147e0da94`). Nothing in the application opens, closes or funds channels.
- The backend's Fiber client accepts loopback URLs only. RPC is never exposed through the tunnel.

## RPC calls used

| Call | Purpose |
| --- | --- |
| `new_invoice` | Create the sponsor funding invoice (testnet currency `Fibt`) |
| `get_invoice` | Check whether the funding invoice or a payout invoice is `Paid` |
| `parse_invoice` | Validate a participant invoice: currency `Fibt`, amount equal to the reward, payment hash present |
| `send_payment` | Send exactly one reward payment per claim |
| `get_payment` | Reconcile a payment status |

## Safety rules enforced in code

- One claim per participant per challenge, enforced before any budget is reserved.
- Budget is reserved at claim time and moved to paid only after the payment is confirmed `Success` and the returned preimage hashes to the invoice payment hash.
- `send_attempted` is persisted before the send. If the outcome is ambiguous (timeout, crash), the worker reconciles with `get_payment` and never sends again.
- Invoices for another currency, wrong amount or an already-used payment hash are refused.
- The payout worker is idle when no claim is pending and logs sanitized errors with timestamps.

## Recorded evidence

The first genuine settlement (2026-12-09) is documented, with public identifiers only, in `FIBER_TESTNET_PAYMENT_PROOF.md`: payment hash `0xdc11d14dce0d7ba9c6daa2d93af80624dcdd84cc2c1bb33b039325fd7a66fd9f`, payer `Success`, receiver invoice `Paid`, exactly 1 CKB, channel unchanged.

## Reproducing it

See `DEMO_WORKFLOW.md`. A second payout needs a newly funded challenge, which requires sponsor funding and was not initiated.
