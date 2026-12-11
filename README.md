# Walk

Walk is an Android fitness app: it reads your steps from Health Connect, shows goals, streaks, records and achievements, lets you share daily totals with friends and communities, and lets organisers run challenges. An optional, restricted **testnet** reward layer lets a sponsor fund a challenge with a **Fiber** payment, pays verified walkers into a **Walk Wallet**, and lets them withdraw over Fiber.

Fitness, friends, communities and challenges work without any crypto knowledge. On this testnet service every registered account can use the wallet, the faucet, sponsor a campaign and take part in rewards by default (the platform policies are visible to the operator in Walk Admin). See WALK_CURRENT_STATE.md for the authoritative status and WALK_STORY_AND_BUSINESS.md for the purpose and business thinking.

## Status in one paragraph
Alpha, testnet only. Working end to end with controlled accounts: sponsor funds a campaign by paying a Fiber invoice, a walker's activity is reviewed by a human, the reward is credited to the Walk Wallet, and the walker withdraws over Fiber; the ledger reconciles against the Fiber node. Wallet credits and milestone credits are **internal accounting entries, not Fiber payments**. Not production: debug-signed APK, custodial testnet wallet, hosting on a laptop, human-reviewed activity evidence.

## How Walk uses Fiber
| Step | Mechanism |
|---|---|
| Sponsor funds a campaign | Walk creates a Fiber invoice (`fibt…`, testnet) for the budget; the campaign opens only after Fiber reports it Paid |
| Wallet deposit | A Fiber invoice created for the user; credited when Fiber reports it Paid |
| Reward claim into the Walk Wallet | Internal ledger movement (campaign escrow to the user), **not** a Fiber payment |
| Reward claim to an external invoice | Fiber payment from Walk's node to the user's invoice |
| Withdrawal | Fiber payment to the user's invoice; never resent after an uncertain result; reconciled by lookup |
Two Fiber nodes run locally: Node B holds Walk's backing liquidity; Node A plays an external user's wallet for demonstrations. Details: `FIBER_INTEGRATION.md`, `FIBER_TESTNET_PAYMENT_PROOF.md`, `WALLET_ARCHITECTURE.md`.

## Requirements
- Node.js 22 (uses `node:sqlite`); no backend package installation needed.
- For the app: Node and the Expo toolchain (`npm install`), Android SDK for local builds, an Android phone with Health Connect.
- For real money-path demos: a Fiber testnet node (`fnn`) with RPC on loopback, a funded channel, and the testnet RPC of CKB.

## Install and run the tests (no Fiber node needed)
```powershell
npm ci                                          # .npmrc sets legacy-peer-deps, which the lockfile was generated with
```
```powershell
cd backend
node --no-warnings --test test/*.test.mjs      # whole backend suite, uses mock Fiber
cd ..
npm test                                        # domain tests plus backend tests
npx tsc --noEmit ; npx expo lint                # app typecheck and lint
```
## Run the API against a Fiber node
Copy `.env.example`, then set (see `backend/README.md` for the full security model):
```
WALK_API_PORT=8787  WALK_DATABASE_PATH=backend/data/walk.sqlite
WALK_FIBER_RPC_URL=http://127.0.0.1:8237   # loopback only; refused otherwise
WALK_REWARD_NETWORK=testnet  WALK_WALLET=testnet-custodial
```
```powershell
node --no-warnings backend/start-demo-service.mjs
```
A restart that snapshots the database first: `backend\restart-api.ps1`.

## Build the Android app
```powershell
$env:EXPO_PUBLIC_WALK_API_URL="https://<your-api-host>"
npx expo prebuild --platform android ; cd android ; ./gradlew assembleRelease
```
The release APK in this repository's history is signed with the Android **debug** key (alpha).

## Known limitations (not hidden)
Custodial testnet wallet; single laptop host; activity authenticity is human-reviewed on testnet and cannot be proven by Health Connect alone; no independent users yet; ranked, first-finisher and team reward models are planned, not built. See `LIMITATIONS_AND_ROADMAP.md`, `WALK_FULL_PRODUCT_AUDIT.md`.
