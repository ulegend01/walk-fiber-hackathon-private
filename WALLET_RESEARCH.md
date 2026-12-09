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
