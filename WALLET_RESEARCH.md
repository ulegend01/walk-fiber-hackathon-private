# Wallet integration research (2026-12-09)

Question: how can a Walk participant receive a Fiber reward without Walk holding their money? Findings come from web search results only; I have **not** built or tested any option below. Fiber docs are versioned and marked unstable, so re-check them before relying on method names.

## Options found

| Option | What it is | Fit for Walk | Status |
|---|---|---|---|
| **External wallet or node (current)** | User creates a Fiber invoice in their own node/wallet (`new_invoice`: amount in shannons as hex, currency `fibt` on testnet, optional expiry) and gives it to Walk, whose payer node pays it. | Works today; no custody by Walk. Needs the participant to run something Fiber-compatible. Invoices are bech32m; states Open, Received, Paid, Cancelled, Expired. | Implemented and used for the first testnet payout (Node A stood in for the participant). |
| **fiber-js (WASM Fiber node)** | WebAssembly build of the Fiber node embeddable in JavaScript apps; started from a TOML config. Targets browser wallets and web apps. | Possible for the **web** client; unproven on React Native/Hermes, and a participant node needs channels, liquidity and key storage. | Not tested. Package naming differs across doc pages (`fiber-wasm`); verify on npm. |
| **CCC (CKB wallet connector SDK)** | Official-recommended JS/TS SDK for connecting CKB wallets and building transactions. A pull request on its repository adds a Fiber package built on fiber-js (appeared still open). | Useful for wallet connection and CKB addresses; Fiber channel receiving through it is not established. | Not tested. |
| **fiber-pay SDK** | Community project; a forum post says v0.2.1 added fiber wasm + passkey components and a browser-wallet example. | Interesting for a passkey-based browser wallet. Community, early. | Not tested. |
| **CKB light client WASM** | Separate WASM light client for CKB chain access. | Not a Fiber payment receiver. | Not relevant yet. |
| **Walk-hosted custodial wallet** | Walk stores participants' funds/keys. | **Rejected**: insecure and misleading by default; would make Walk a custodian. | Will not be built. |

## Recommendation
1. Keep the external-wallet invoice flow as the honest default, with clear copy that Walk has no wallet or balance (done in Rewards).
2. Next experiment, only with approval for any live testing: a **web** receive flow that runs fiber-js in the browser to mint an invoice for a testnet claim, on a throwaway key. Decide on mobile only after that works.
3. Use CCC only if wallet connection or address display is needed; do not assume it supports Fiber receiving until its Fiber package is released.
4. No live payments, funding or channel changes are made for research.

## Sources
- https://fiber-docs-9gt8fjy92-ckba-team.vercel.app/docs/build/toolchain
- https://fiber-docs-9gt8fjy92-ckba-team.vercel.app/docs/quick-start/run-a-node/fiberjs
- https://docs.nervos.org/docs/sdk-and-devtool/ccc
- https://docs.nervos.org/docs/integrate-wallets/ccc-wallet
- https://talk.nervos.org/t/fiber-pay-an-ai-friendly-cli-for-fiber-network/9974/7
- https://fiber-docs-i5slosous-ckba-team.vercel.app/docs/concept/payments/invoice-guide
- https://fiber-docs-eight.vercel.app/docs/quick-start/connect-nodes

## Experiment results (2026-12-09, isolated, unfunded)

Setup: `@nervosnetwork/fiber-js@0.10.1` bundled with esbuild, served from `127.0.0.1` with COOP/COEP headers, run in the in-app browser. A disposable in-memory key, no funds, no channels, no peers, no connection to any existing node. All state was deleted afterwards.

| Question | Result | Evidence |
|---|---|---|
| Browser-node initialisation | Works. Needs `crossOriginIsolated` (COOP `same-origin` + COEP `require-corp`) or the node cannot be created. Start-up took about 11.5 s; the WASM payload is roughly 45 MB raw. | Tested |
| `start()` signature | The 4th argument is a reserved `undefined`; leaving it out passes the log level into the wrong slot and the DB worker panics ("Invalid log level"). | Tested (my own first attempt failed this way) |
| Receive invoice | `newInvoice({ amount: hex shannons, currency: 'Fibt', description, expiry })` returns a signed `fibt…` invoice, status `Open`. A too-small `final_expiry_delta` is rejected; omit it. No channel is needed to *create* an invoice. | Tested |
| Payment status | `getInvoice({ payment_hash })` returns `status`. Not tested beyond `Open` (no payment was made). | Partly tested |
| Persistence | Same key + same `databasePrefix` after `stop()` and a fresh start gives the same pubkey and the invoice is still `Open`. | Tested |
| Storage loss | Clearing site data gives a different identity; the old invoice is gone. The node's key lived in `localStorage` in plain text in my test, and the SDK offers no encryption or recovery of its own. | Tested |
| Inbound liquidity | **Cannot receive a payment without a channel that has funds on the other side.** The node has 0 channels. This is the decisive limit (docs: liquidity overview). | Docs + tested (0 channels) |
| Version compatibility | The browser runtime is **0.10.1**; our payer node reports **0.11.0-rc2**. New channels need V2-compatible peers; whether 0.10.1 and 0.11.0-rc2 interoperate is **untested** and testing it means connecting to our node. | Node version read-only; interop unknown |
| Hosted LSP | Ships only in v0.11.0-rc1+, "devnet and testnet evaluation only". The wallet still opens a channel first via external funding. Invoices carry a trampoline hint that 0.10.1 payers cannot decode; the LSP sees payment details. Fees and minimums are not published. | Docs |
| Passkeys / recovery | `@fiber-pay/sdk` (community, v0.3.1, declares fiber-js `~0.9.0`, only tested by the site with 0.10.1) has a passkey credential provider. How it encrypts and recovers is not documented, and "the root key alone is not enough to recover a channel". | Docs |
| Always-on receiving | The page says a browser node may pause when backgrounded and recommends an always-online `fnn` for reliable receiving. | Docs |
| Android / React Native | No documented option. WASM + workers + SharedArrayBuffer + IndexedDB are browser features; this cannot run in the React Native runtime. A web app in Android Chrome is the only candidate and was not tested on a phone. | Docs; not tested |
| Spending received funds | The node API has `sendPayment`, so received channel balance is spendable from the same node; getting it on-chain means closing the channel. Not tested. | Docs; not tested |

### Verdict
An integrated "Walk wallet" is **not feasible for ordinary participants today**: receiving needs a funded channel, the browser node must stay open, its key is unencrypted by default, losing browser data loses the identity and channel state, the Hosted LSP is a release candidate, and our payer is on a different release line from the browser SDK. It stays out of the product.

### What a participant can do today
Keep the external invoice flow, but make it understandable (Rewards screen): the participant's own Fiber node or wallet creates the invoice and they keep the keys; Walk never holds a balance. The honest limitation is that no consumer-grade Fiber mobile wallet that we could verify exists yet, so this path currently suits technical testers. Hackathon reviewers see the real flow via the funded challenge and the paid payout.

### Live experiment that needs approval (nothing below has been done)
To prove end-to-end receiving into a participant-controlled browser node, all of this is required:
1. Our payer node opens a **channel to the browser node** (our funds locked for the channel; testnet CKB plus an on-chain fee; the exact amount depends on the node's minimum channel size, which I would read from its config first).
2. The browser node must be **reachable over `wss://`** from our node or dial out to a public WSS peer; today our P2P port listens only on loopback, so this changes network exposure of the existing node.
3. 0.10.1 / 0.11.0-rc2 interoperability is unknown and a failure could leave a half-open channel.
4. The browser page must stay open for the payment, with its key backed up by the participant.
Because items 1 and 2 change the existing node and lock funds, I have not started them.
