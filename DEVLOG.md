# Walk engineering log

This log records verified engineering work and decisions for the CKB Fiber Product Hackathon. Times use Africa/Lagos (UTC+1) unless stated otherwise.

## 2026-12-04 — takeover audit

- Preserved the existing Android working tree. At audit time `App.tsx`, `app.json`, `package.json`, `package-lock.json`, and `eas.json` already had uncommitted changes.
- Confirmed the project uses Expo SDK 57, React Native 0.86.3, TypeScript 6.0.3, and `react-native-health-connect` 4.1.3.
- `tsc --noEmit`: passed.
- Walk preparation prototype: all 9 Node tests passed.
- Expo public configuration resolves correctly, including Android package `com.walklab.healthconnect`, min/compile/target SDK 26/36/36, and `android.permission.health.READ_STEPS`.
- `expo-doctor` could not complete in the initial sandbox because npm registry DNS access was unavailable; this is an environment/network result, not an application failure. A retry with authorized network access is pending.
- ADB 37.0.3 is installed, but the Xiaomi device was not visible through ADB or Windows PnP during the first audit. Real Health Connect retrieval remains unverified until the USB connection is visible.
- Fiber v0.11.0-rc2 is installed in `C:\Users\[LOCAL USER PATH REDACTED]\.fiber-testnet`. The active config is testnet, CKB RPC is `https://testnet.ckbapp.dev/`, Fiber RPC is loopback `127.0.0.1:8227`, and P2P listens on port 8228. No Fiber process/listener was active during the initial audit.
- The Fiber installation contains no retained text runtime log; prior evidence is in the node database, so the next reproduction must capture stdout/stderr. No new public channel will be opened until node state, balance, peer compatibility, and prior failure evidence are checked.
- Official Fiber RPC documentation defines the opening progression as `NegotiatingFunding` → `CollaboratingFundingTx` → `SigningCommitment` → `AwaitingTxSignatures` → `AwaitingChannelReady` → `ChannelReady`. A disappearance from default `list_channels` is not by itself proof of funding: pending/failed openings must be queried with `only_pending`, while abandoned openings are explicitly removed from the manager/database.

### Decisions

- Do not overwrite or clean the existing working tree.
- Keep Fiber RPC bound to loopback.
- Prefer a controlled two-local-node test if the public relay remains incompatible or non-diagnostic; use separate identities, data directories, RPC ports, and P2P ports.
- Never classify a payment as successful without a real paid invoice/payment status from live testnet nodes.

## 2026-12-05 — native build and Fiber diagnosis

- Expo Doctor retry with network access: 21/21 checks passed.
- Android CNG prebuild completed. The first native build exposed environment issues, not TypeScript/application errors: restricted Gradle cache access, missing CMake 3.22.1, and Windows' 260-character Ninja path limit.
- Installed CMake 3.22.1 with the official Android CLI. Used an isolated short Gradle cache and regenerated stale CMake/codegen outputs.
- `:app:assembleDebug -PreactNativeArchitectures=arm64-v8a`: **passed** (346 tasks; 314 executed, 32 up-to-date). Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk` (64,643,712 bytes). Remaining Gradle messages are third-party deprecation/manifest warnings.
- ADB daemon now starts successfully, but the Xiaomi device is absent from both `adb devices -l` and Windows PnP. APK installation and genuine Health Connect retrieval therefore remain externally blocked; no step result has been claimed.
- Fiber persisted failure evidence for the prior 600 CKB attempt: `Funding failed during NegotiatingFunding phase ... Failed to call CKB RPC ... error decoding response body`. The 600 CKB amount equals the recorded local balance; the failure was not relay-liquidity negotiation.
- Verified `https://testnet.ckbapp.dev/` currently returns valid JSON over five consecutive tip queries and indexes one 10,000 CKB funding cell for the node lock.
- Verified official testnet relay nodes 1 and 2 are both v0.11.0-rc2 with `CHANNEL_V2_REQUIRED`.
- Performed exactly one controlled **private** 499 CKB retry to node 1. It remained at `NegotiatingFunding` with flags `OUR_INIT_SENT|INIT_SENT`, no remote balance, no funding outpoint, and no transaction hash. It was safely abandoned under channel ID `0xc4964f8dc8b00a0a17813e3e1c106db9683142bbaa20b75ac01d4c315b38ab44`; no funds were locked.
- Created the separate node-B installation at `work/fiber-node-b` with RPC 8237, P2P 8238, loopback-only P2P binding, and auto-accept disabled. Its first startup failed before RPC because a fresh `fiber/sk` identity file does not yet exist. The failure is captured in `node-b-error.log`; no key was copied and no identity was reused.

### Two-node recovery and Walk implementation pass

- Node B subsequently started successfully as an independent v0.11.0-rc2 node on RPC 8237/P2P 8238 with Fiber node ID `02309d35d29857622bcf7ca277bce54bb08de58d1f61d303bb636a271f86498503`. Its log confirms a separate Fiber identity and the correct CKB testnet chain hash.
- The attempted local A-to-B channel workflow did **not** reach either node: both processes had ended before the RPC calls ran, and Node B's retained log contains no peer or channel event after startup. No additional channel, outpoint, transaction, or payment was created.
- Both CKB signing-key files are encrypted. The current process environment and PowerShell history contain no `FIBER_SECRET_KEY_PASSWORD`. Node A rejects an empty password; its funded key was left untouched and was not brute-forced or replaced. A genuine payment remains blocked until the existing Node A key password is supplied securely. Node B is unfunded and its CKB key can be rotated later while retaining its independent `fiber/sk` identity.
- Rechecked the Xiaomi through the explicit Android SDK ADB executable and Windows PnP. The ADB daemon starts, but no device is attached and no Xiaomi/Android/ADB PnP device is present; real Health Connect retrieval remains blocked by the physical USB connection.
- Continued the Walk application from the existing source. The Health Connect screen now derives a 7-day total, daily-goal count, current streak, per-day progress, and accessible progress/button state exclusively from real `Steps` aggregate results. Local-day boundaries are converted to instants only for the Health Connect query, avoiding UTC date-key drift.
- Added the Expo SDK 57 ESLint configuration and SDK-compatible dev dependencies through `expo lint`. Validation after the implementation: source ESLint **passed**, `tsc --noEmit` **passed**, Expo Doctor **21/21**, and a clean Android Metro/Hermes export **passed** (588 modules, 1.5 MB bundle). The temporary export directory was removed after verification.
- `npm install` reports three moderate transitive advisories. No forced dependency upgrade was applied because `npm audit fix --force` could introduce breaking changes; this needs a separate evidence-based dependency review.

## 2026-12-06 — secure runtime, real payment, and consumer foundation

- Added a native Windows password prompt for Node A. The user entered the password directly into the local prompt; it was protected with Windows DPAPI for the current user and was never printed, returned to the agent, written to a log, or placed in shell history.
- Node A and Node B now run through persistent desktop supervisor processes rather than temporary terminal sessions. They use independent Fiber identities, data directories, encrypted CKB keys, RPC ports (8227/8237), and P2P ports (8228/8238). Both report Fiber `0.11.0-rc2`, the testnet chain hash, and a synchronized network graph.
- Funded Node B's independently generated testnet address with 10,000 faucet CKB. Faucet transaction `0x4c6fbc55cd61519c0f8c7169cc31c46f3b78a056f0f1b0cc4dd6b762b35a302e` was independently verified as `committed` through `https://testnet.ckbapp.dev/`.
- Opened exactly one replacement private, bidirectional local channel. Node A contributed 499 CKB and Node B contributed 100 CKB. Both nodes reached `ChannelReady` with channel ID `0xf6f573c940361ce1615dd5bd4c915cbaeb8f8b278a00fa5264f1b78147e0da94` and committed funding outpoint `0xa68f9813b8d69fadb3a16be1bcba1c6943ccc6830edc9757c63b7ed25de7986c00000000`.
- Completed one genuine invoice payment of 100,000,000 shannons (1 CKB) from Node A to Node B. Payment hash `0x8a5b39068468af1ce71390508433708b3037731ced93e699577ea6b852b4539b` reached payer status `Success`; the matching receiver invoice reached `Paid`; a preimage was learned; fee was zero for the direct channel.
- Channel balances changed from Node A/B `0x94a39af00` / `0x0` to `0x94443ce00` / `0x5f5e100`, exactly matching the 1 CKB transfer. Both nodes remained `ChannelReady` after payment. No simulated or relay-only state is counted as proof.
- Continued the consumer application with Expo Router tabs, onboarding/profile persistence, SecureStore-backed device-local session identity, SQLite WAL storage, daily dashboard calculations from Health Connect only, free challenge persistence, and domain rules that prevent unfunded sponsored challenges from producing claims.
- Added persistent private community creation and owner membership tied to the saved local profile. The interface deliberately keeps rankings empty rather than fabricating users or activity; cloud invites and multi-user membership remain gated on production authentication.
- Added `npm test` as the repeatable domain-test command. Sponsored reward eligibility requires confirmed funding, verified completion, a positive shannon amount, and a real 32-byte Fiber payment hash before a claim can become paid.
- Rebuilt the SDK 57 Android app after the Router/SQLite and community integration. `:app:assembleDebug -PreactNativeArchitectures=arm64-v8a` passed (411 tasks; 15 executed, 396 up-to-date). Current debug APK is 82,113,859 bytes with SHA-256 `FD187506311E3CBAD8D521CF6109E2DDDB1479736EE3CC73F3AA648182D53B69`.
- Final validation for this pass: `npm test` passed 12 domain assertions, `tsc --noEmit` passed, ESLint passed, and Expo Doctor passed all 21 checks. The test command now compiles its own isolated domain bundle instead of relying on a stale generated directory.
- The Xiaomi remains absent from `adb devices -l`; APK installation and genuine Health Connect step retrieval remain blocked only on the physical USB connection/authorization. No step value has been claimed.

## 2026-12-07 — shared platform and reward-security phase

- Added a Node 22 backend using built-in HTTP, crypto, and SQLite APIs. It provides shared accounts, opaque bearer sessions, communities, expiring invitations, synchronized memberships, verified leaderboards, sponsored challenges, participation, reward claims, and an administrator payout queue.
- Passwords are salted scrypt hashes and only SHA-256 session-token hashes are stored. Public registration cannot assign sponsor or administrator authority; roles are changed only through the host-side management command.
- Integrated Fiber through loopback-only RPC. Challenge creation produces a genuine funding invoice, and a challenge cannot activate until the backend re-reads that exact invoice as `Paid`. Claims use exact-amount payout invoices and an administrator-only worker.
- Reward safety is enforced by a unique challenge/user claim, a unique payout payment hash, atomic budget reservation, pre-send payment-state checks, and idempotent paid-state handling. Tests verify duplicate claims, exhausted budgets, unauthorized payout processing, and repeated worker execution cannot produce a second payment.
- Shared step ingestion accepts only `health-connect` activity with a short-lived, single-use server nonce and a successful external device-attestation response. Manual or simulated sources are rejected. If no production verifier is configured, ingestion fails closed and no shared reward eligibility is created.
- Live Fiber smoke verification re-read the existing 1 CKB payment invoice as `Paid`. It also created one new genuine 1 CKB sponsor-funding invoice on Node B and re-read it as `Open`, payment hash `0x2d521d7df7caa6bdb1ec8e71cd6b46f5bd5bd28a16c08776c023bb988eae34fb`. No payment was sent, no channel was opened, and no funds moved during this smoke check.
- Expanded the mobile app with shared account registration/login, invitations and synchronized community membership, real multi-user leaderboard views, sponsored challenge discovery/joining, sponsor funding studio, verified reward claims, and claim history. Free private challenges and non-financial fitness value remain available without a backend.
- The public Expo environment contains only `EXPO_PUBLIC_WALK_API_URL`; no secret is placed in the application bundle. Without a deployed HTTPS API URL, shared features accurately report that they are unavailable while local fitness features continue to work.
- Validation after implementation: TypeScript passed, ESLint passed, 12 existing domain assertions passed, and the backend adversarial lifecycle suite passed.
- A live-source secret review found no private keys, wallet files, production credentials, tokens, signing keystores, or health-data exports. Git history has one initial commit, no remote is configured, and generated databases/environment/key files are ignored. Details are recorded in `BACKUP_READINESS.md`; remote upload remains explicitly gated on owner approval.
- The first Android release attempt reached native release compilation but could not resolve React/Hermes release artifacts because Maven Central DNS was blocked. A retry downloaded and cached the official artifacts. Regenerating Android then re-exposed Windows' 260-character native-header limit; the final build used the dedicated short Gradle cache `C:\Users\[LOCAL USER PATH REDACTED]\g` and passed the previously failing CMake tasks.
- Removed `expo-dev-client` from the runtime and explicitly blocked external-storage and system-overlay permissions before the final consumer build. The merged APK requests only Internet, Vibrate, Health Connect steps, biometric/fingerprint compatibility, and Android's scoped dynamic-receiver permission.
- Final standalone arm64 release build: `:app:assembleRelease` **passed** (433 tasks; 201 executed, 232 up-to-date). Metro bundled 1,260 modules into `assets/index.android.bundle`, so the app does not require a running development server.
- Installable artifact: `artifacts/Walk-1.0.0-arm64-release.apk`, 40,532,604 bytes, SHA-256 `CF043DC87F4DE18DFCE32009AB8D4469F1BD0DE2BB7056B558713F3E1444F80B`. `apksigner` verified APK Signature Scheme v2. It uses the local Android debug certificate and is suitable for direct hackathon testing, not Play Store release; production distribution needs a protected release signing key or managed EAS credentials.
- Final validation after the hardened build: direct ESLint passed, `tsc --noEmit` passed, 12 domain assertions passed, the adversarial backend lifecycle suite passed, and Expo Doctor passed all 21 checks.
- `adb devices -l` still lists no device. The APK was therefore not installed on the Xiaomi and no genuine Health Connect step reading was claimed in this phase.
- Final read-only infrastructure check: both loopback Fiber RPC endpoints (8227 and 8237) responded successfully and reported version `0.11.0-rc2`. No channel, invoice, payment, or node configuration was changed by this check.
- Completed one genuine backend-created sponsor-funding flow over the existing channel, with no new channel or peer. Walk challenge `chl_f7e30d1c-f9ec-48c8-907f-44fc6d112510` created an exact 1 CKB testnet funding invoice; Node A paid it; payer status reached `Success`; Node B invoice status reached `Paid`; and the Walk service changed funding/challenge state from `pending`/`draft` to `confirmed`/`active`. Payment hash: `0x0cb0eb7d1dff30b430187c7857c62275cb85d7f9d95dd3b0234e8410216c6fdd`.
- The live sponsor harness deliberately did not create verified activity or a reward claim. A genuine payout remains gated on a real connected-device Health Connect reading plus a configured production attestation verifier; simulated steps were not used to bypass that control.
