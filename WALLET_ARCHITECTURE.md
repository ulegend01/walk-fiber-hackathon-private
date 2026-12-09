# Walk Wallet: financial architecture (2026-12-09)

Goal: an ordinary participant receives, sees, controls and withdraws a reward without running a Fiber node, and an organiser funds a campaign from a balance or an external wallet. Wallet use stays optional; fitness, social and free challenges never need it.

Evidence base: official Fiber docs (wasm-node, JS SDK, connect-wasm-node, fiber-pay, fiber-lsp-sdk, hosted LSP, FFI guide, invoice guide, multi-hop tutorial), `WALLET_RESEARCH.md` (browser-node experiment), a read-only inspection of Walk's two nodes (`REWARD_TRACE.md`), and a web search for ecosystem wallets. "Verified" below means I ran it; everything else is documentation.

## What the ecosystem actually offers (verified against docs, not assumed)
| Candidate | Android / React Native | Fiber version | Key ownership | Receiving | Verdict |
|---|---|---|---|---|---|
| fiber-js (WASM browser node) | Browser only (workers, SharedArrayBuffer, IndexedDB). Not Hermes/React Native. | 0.10.1 | User's browser; plaintext in my test, no recovery | Needs a funded channel and an open page | Verified: starts, mints invoices, loses identity on storage clear. Not a consumer wallet. |
| fiber-pay SDK | Browser/React (community) | declares fiber-js ~0.9, site tests 0.10.1 | Passkey/password providers; recovery undocumented | Same as above | Community, early |
| fiber-ffi (native node for Android/iOS) | Android build exists | pins fnn **0.9.0-rc2** | App-held | Full node per process | Exploratory, not on our version |
| Hosted LSP + client signer (Rust `fiber-lsp-sdk`; community TS `fiber-lsp-sdk@0.1.1`, WASM) | TS: browser and Node 24; React Native not stated. Rust: "native binding supplied by the app" | **0.11.0-rc1**, devnet/testnet evaluation only | Wallet keeps root and channel-signing keys; LSP never holds them | LSP buffers while offline; wallet must still open a private channel via external funding first, so the user needs on-chain CKB | **Best non-custodial path**, but rc software, no mobile embedding, high effort |
| External Fiber wallets | None found with native Fiber receive. Searches found only faucet/JoyID (on-chain) and demos that pay to a JoyID address | n/a | n/a | n/a | Not available to ordinary users today |
| Custodial testnet ledger on Walk's Fiber node | Works on any client | **0.11.0-rc2 (our node, verified)** | **Walk holds the balance**; user holds an account | Instant for claims (ledger credit); deposits and withdrawals are real Fiber payments | **Deliverable before the deadline**, needs your custody approval |

## Decision
1. **Build a clearly labelled custodial testnet Walk Wallet MVP** on a proper double-entry ledger, locally and against a mock Fiber until you approve live use. It is the only option that can give a participant a visible balance, one-tap claiming, a QR deposit and an invoice withdrawal before 2026-12-17, and it runs on the Fiber version we already operate.
2. **Keep the external-invoice claim path** as the alternative destination.
3. **Pursue the non-custodial route separately** (Hosted LSP + client signer). It needs an isolated LSP-enabled `fnn` (the v0.11.0-rc1 release asset includes `lsp`; Node 24 for the TS SDK), a signer embedded in the app (WebView/WASM or a native binding of the Rust crate), and on-chain CKB for the user's channel. That is post-hackathon unless you approve an isolated devnet experiment.

## Custody disclosure (shown in the app)
Balances in the Walk Wallet are entries in Walk's ledger, backed by testnet CKB held in a channel on a Walk-operated Fiber node. **Walk holds the funds and the keys; you hold a claim on them.** They have no real-world value. Withdrawals pay a Fiber testnet invoice you provide. An internal credit is never presented as a Fiber payment and never gets a payment hash.

## Ledger design (exact integers, no editable balance)
- Entries are immutable rows in `wallet_ledger`: `(id, txn_id, account, delta_shannons, kind, ref, idempotency_key UNIQUE, created_at)`. Every transaction's entries sum to zero (double entry).
- Accounts: `user:<id>:available`, `user:<id>:withdrawing`, `campaign:<id>:escrow`, `walk:backing` (funds Walk holds on the node), `external:fiber` (the outside world).
- Balances are sums of entries; there is no balance column to edit. Idempotency keys (`deposit:<payment_hash>`, `withdraw:<invoice_hash>`, `claim:<challenge>:<user>`, `fund:<challenge>`) make repeated notifications, double taps and concurrent requests harmless; all multi-entry writes run in one SQLite transaction.
- Reconciliation: liabilities (all `available` + `withdrawing` + `escrow`) must equal the `walk:backing` balance and must not exceed the node's reported local balance. The wallet refuses to credit or promise when backing would fall short.
- Separation: user funds, sponsor funds (campaign escrow), pending payments (`withdrawing`) and Walk's own operational liquidity (anything on the node beyond liabilities) are different accounts.

## Flows
- **Deposit (Fiber):** create an exact-amount invoice on Walk's node, show QR, credit only when the node reports `Paid`, once. Expired invoices never credit; late or repeated notices are ignored by the idempotency key.
- **Deposit (on-chain CKB): not implemented.** On-chain CKB is not spendable over Fiber without a channel-funding step, and a cell needs about 61 CKB minimum. Not claimed.
- **Claim to Walk Wallet:** same eligibility and evidence checks as today, then campaign escrow moves to the user's available balance in one transaction. The claim record says "credited to wallet" with no payment hash.
- **Claim to an external wallet:** unchanged Fiber payment.
- **Fund a campaign from the wallet:** available moves to campaign escrow in one transaction, then the campaign activates. Insufficient balance fails before anything changes. The sponsor grant cap still applies.
- **Fund a campaign from an external wallet:** unchanged funding invoice (real Fiber settlement); the dashboard labels it.
- **Withdraw (Fiber invoice):** reserve first (available to withdrawing), then pay from the node. Success finalises. A definite failure releases the reservation. An uncertain result stays reserved until the payment status is known. Duplicate invoices are refused. **On-chain withdrawal from Fiber balances is not supported** (it needs a channel close).

## Not included
Real funds, on-chain deposit, on-chain withdrawal, key recovery (there are no user keys), the LSP signer, and any live activation. Live use needs your approval.

## Status (2026-12-09 evening)
Implemented and deployed to the local demo API (testnet only): allowlisted accounts `[ACCOUNT IDENTIFIER REDACTED]` and `[ACCOUNT IDENTIFIER REDACTED]`; no HTTP route can grant access. Hardened ledger (non-negative invariant, append-only, idempotent, solvency gate), withdrawals that release a reservation only on a definite failure, crash-recovery tests, QR display and scan, external and wallet funding views, transaction details. On-chain CKB deposit/withdrawal: **planned, not implemented** (needs a channel-funding or close step and about 61 CKB minimum cells); no on-chain address is shown anywhere.

## Migration path to user-controlled funds (kept alive, not abandoned)
1. **Now**: custodial ledger on one Walk node, allowlisted, testnet.
2. **Next (isolated experiment, no live funds)**: run an LSP-enabled `fnn` from the v0.11.0-rc1 release (`lsp` feature, Biscuit keys, watchtower on) on a fresh devnet. Build a throwaway wallet with the community `fiber-lsp-sdk@0.1.1` in Node 24 to prove tenant registration, external-funded private channel opening, hold-invoice receive and signing.
3. **Then**: embed a signer in the app. Options to test: WebView-hosted WASM signer, or a native binding of the Rust `fiber-lsp-sdk`. Keys live in Android Keystore-protected storage; recovery via a user-held backup phrase or passkey (design and threat model first).
4. **Later**: the participant's wallet becomes a private channel with the LSP. Walk stops holding user balances; the ledger shrinks to campaign escrow only. Migration of existing custodial balances = withdrawal to the new wallet's invoice.
5. Preconditions: stable Fiber release (not rc), a mobile-capable signer, on-chain CKB for channel funding, an LSP operating cost model. Until then every screen keeps the custody disclosure.
