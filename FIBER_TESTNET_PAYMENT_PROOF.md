# Walk Fiber testnet payment proof

Verified on 2026-12-06 using two independent local Fiber `0.11.0-rc2` nodes and CKB testnet. This file contains public identifiers only; it contains no passwords, private keys, or payment preimage.

## Nodes

- Node A RPC/P2P: `127.0.0.1:8227` / `8228`
- Node A pubkey: `03dfa39f71c46bff8c2b42002832dc588cf394f1b7afeb8a308d93649bee2d1819`
- Node B RPC/P2P: `127.0.0.1:8237` / `8238`
- Node B pubkey: `02309d35d29857622bcf7ca277bce54bb08de58d1f61d303bb636a271f86498503`

## On-chain funding

- Node B faucet transaction: `0x4c6fbc55cd61519c0f8c7169cc31c46f3b78a056f0f1b0cc4dd6b762b35a302e`
- Faucet transaction status: `committed`
- Channel ID: `0xf6f573c940361ce1615dd5bd4c915cbaeb8f8b278a00fa5264f1b78147e0da94`
- Funding outpoint: `0xa68f9813b8d69fadb3a16be1bcba1c6943ccc6830edc9757c63b7ed25de7986c00000000`
- Channel funding: Node A 499 CKB; Node B 100 CKB
- Final channel state on both nodes: `ChannelReady`

## Payment

- Direction: Node A to Node B
- Amount: 100,000,000 shannons (1 CKB)
- Payment hash: `0x8a5b39068468af1ce71390508433708b3037731ced93e699577ea6b852b4539b`
- Sender status: `Success`
- Receiver invoice status: `Paid`
- Sender learned preimage: yes (value intentionally omitted)
- Direct-channel fee: 0 shannons

Balances before payment:

- Node A local / Node B local: `0x94a39af00` / `0x0`

Balances after payment:

- Node A local / Node B local: `0x94443ce00` / `0x5f5e100`

The delta is exactly 100,000,000 shannons. The channel remained `ChannelReady` on both nodes after settlement.

## Backend-created sponsor funding

Verified on 2026-12-07 through the Walk backend service and its loopback-only Fiber client, using the same existing channel. No new peer or channel was created.

- Walk challenge ID: `chl_f7e30d1c-f9ec-48c8-907f-44fc6d112510`
- Direction: Node A payer to Node B backend receiver
- Budget: 100,000,000 shannons (1 testnet CKB)
- Payment hash: `0x0cb0eb7d1dff30b430187c7857c62275cb85d7f9d95dd3b0234e8410216c6fdd`
- Payer status: `Success`
- Backend funding invoice status: `Paid`
- Walk funding status after verification: `confirmed`
- Walk challenge status after verification: `active`

The live harness first asserted that the backend-created challenge was `draft`/`pending`, sent the exact invoice over Node A, polled both independent nodes to terminal states, and then asked the Walk service to verify and activate the same payment hash. No activity or reward claim was fabricated to extend this test into a payout.

## Walk sponsored challenge funding — 2026-12-08

Verified through `backend/test/live-sponsored-funding.mjs` using the persistent Walk database and the existing Fiber Node A → Node B channel. This appends to the previously verified payment records; none were replaced.

- Challenge: `Walk Together: 10K Steps` (`chl_bf0c9aab-6615-4bd1-a283-610875d0db1c`), [ACTIVITY GOAL VALUE REDACTED] target, December 8–22, 2026.
- Budget and per-user reward: 100,000,000 shannons (1 testnet CKB).
- Fiber payment hash: `0xf6affeb10236755929cfc43b813ccf8e2ca8f70da247010f2d2417049aad970d`.
- Payer `get_payment`: `Success`; receiver `get_invoice`: `Paid`; Walk funding verification: `confirmed`; challenge state: `active`.
- Official CKB testnet genesis hash matched: `0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606`. The harness confirmed independent payer/receiver identities and that existing channel IDs/states did not change. It opened no channel.
- No activity, eligibility, claim, or reward payout was created. Activity remains fail-closed because no trusted server verifier is configured.
- Post-restart read-only RPC verification still reports payer `Success`, receiver invoice `Paid`, Fiber v0.11.0-rc2 on both nodes, and exactly one `ChannelReady` channel per node.

## Participant reward payout — 2026-12-09 (human-reviewed testnet demonstration)

First genuine reward settlement through the Walk backend. Public identifiers only; no preimage, invoice string, key or health record ID is recorded here. This appends to all earlier evidence; none was replaced.

- Challenge: `Walk Together: 10K Steps` (`chl_bf0c9aab-6615-4bd1-a283-610875d0db1c`), target [ACTIVITY TOTAL REDACTED], 1 CKB reward, 1 CKB budget.
- Activity evidence: [ACTIVITY TOTAL REDACTED] (Dec 8: 8,114; Dec 9: 3,120), 235 records from one source, the phone's platform step sensor, all recording method 2 (automatic), source policy `platform-sensor-first-v1`. Submitted by the participant account after an explicit consent dialog; approved by the separate host-authorized sponsor account after on-device comparison. This is a trust-based human review, not cryptographic proof of walking.
- Payout invoice: created on Fiber Node A (stands in for the participant's own wallet), currency `Fibt`, exactly 100,000,000 shannons (1 testnet CKB).
- Payout payment hash: `0xdc11d14dce0d7ba9c6daa2d93af80624dcdd84cc2c1bb33b039325fd7a66fd9f`
- Direction: Node B (backend payer) to Node A. Payer `get_payment`: `Success`, fee 0, preimage present. Receiver `get_invoice`: `Paid`, amount 100,000,000, `Fibt`.
- Walk claim: status `paid`; `fiber_payment_hash` equals the payout hash; queued 2026-12-09T08:21:40Z, confirmed 08:22:00Z. The preimage-to-hash check passed inside the service before the claim was marked paid.
- Budget: reserved 0, paid 100,000,000 of 100,000,000. The challenge budget is now fully spent.
- Channel `0xf6f573c940361ce1615dd5bd4c915cbaeb8f8b278a00fa5264f1b78147e0da94` stayed `ChannelReady` on both nodes. Balances before to after: Node B local 300,000,000 to 200,000,000; Node A local 39,600,000,000 to 39,700,000,000. No channel was opened or closed and no additional funding was made.
- Duplicate and replay checks (run against a snapshot copy of the database with a Fiber stub that fails on any send; zero send attempts): a second claim with the same invoice and with a fresh invoice is refused; the sponsor cannot claim; the payout worker and re-processing the paid claim send nothing; approved evidence cannot be re-submitted or re-reviewed; a participant cannot review their own evidence. Claim count stayed at 1.
- Private ignored snapshot: `backend/runtime/walk-post-reward-20261209.sqlite`.
