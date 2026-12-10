# Walk: consolidated handover report (for ChatGPT and the owner)

Prepared 2026-12-10 (evening, after Alpha 2 publication). This replaces the habit of reading isolated candidate updates: it is the single consolidated picture. Detailed chronological records remain in `WALK_FULL_PRODUCT_AUDIT.md`, `ALPHA2_RELEASE_CHECKLIST.md`, `HEALTH_CONNECT_AUDIT.md`, `FIBER_TESTNET_PAYMENT_PROOF.md` and `DEVLOG.md`.

## 0. How to read the evidence labels
| Label | Meaning |
|---|---|
| **AUTO** | Automated test or script passes (code only; no phone) |
| **EMU** | Android emulator test. **None performed** (the emulator image download was not completed and is no longer a release prerequisite) |
| **API** | Exercised over HTTP against the real server code with synthetic data |
| **DEVICE** | Seen on a real phone by the owner or by us (Xiaomi 13T primary, Xiaomi 12X second phone) |
| **INDEP** | A real third person on their own phone. **None yet** |
| **MOCK** | Mock Fiber / fixture data. Never settlement evidence |
| **GENUINE** | Real CKB-testnet Fiber payment on our own two nodes |

## 1. Executive summary
Walk is an Android fitness and social app (Health Connect steps, goals, streaks, records, achievements, friends, communities, challenges) with an optional, allow-listed CKB-testnet reward layer using Fiber. **Alpha 2 (Walk 1.4.0) is published** at https://[HOSTNAME REDACTED]/download/android and byte-verified against the intended artifact. It passed owner-performed physical-device acceptance (ten scenarios on a fresh install of the Xiaomi 12X) and an Alpha 1 to Alpha 2 upgrade on the same phone with account, profile, goal and history retained. The full sponsored-reward lifecycle was demonstrated earlier on genuine Fiber testnet payments with controlled accounts. **No independent user has used Walk yet**; recruiting them is the immediate priority. Not production: debug-signed APK, custodial testnet wallet, laptop hosting, human-reviewed activity evidence. Submission is due Fri 18 Dec 2026 23:59 UTC (internal freeze 15 Dec).

## 2. Alpha 2 release details
| Item | Value |
|---|---|
| Public download | https://[HOSTNAME REDACTED]/download/android (page: https://[HOSTNAME REDACTED]) |
| File | `artifacts/Walk-1.4.0-alpha2-arm64.apk` (= candidate 11), 53,938,415 bytes (51.4 MB) |
| SHA-256 | `7f9223e557a5402831e4a75853fa6f75f70fe3c659d6b7ae247f270a2def7664` (public download re-hashed: identical) |
| Package / version | `com.walklab.healthconnect`, versionName 1.4.0, versionCode 10 (same as Alpha 1; **next release must use 11+**), arm64-v8a, minSdk 26, targetSdk 36 |
| Signer | Android debug key, certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` (same as Alpha 1, so it upgrades in place) |
| Embedded server | `https://[HOSTNAME REDACTED]` only; no loopback, emulator or fixture endpoint; no fixture credentials; no private keys or tokens in the unpacked APK (scan results in the checklist) |
| Alpha 1 (preserved) | `artifacts/Walk-1.4.0-alpha1-arm64.apk`, 53,845,511 bytes, SHA-256 `51dabf67d590939125dbccaea1d16cff47a14d354c7cb486f795b40d30ea3928`, tag `checkpoint-alpha1-published-20261210`. Rollback: point `backend/src/server.mjs` line 34 at it and run `backend/restart-api.ps1` |
| Publish procedure used | preflight, database integrity on a copy, snapshot `backend/runtime/walk-restart-20261210-162417.sqlite`, restart, health check: all passed. Site and `/health` return 200 |
| Earlier candidates | c7 `74c613bc…`, c9 `fbacdacb…`, c10 `9c8f86b5…`, c11 = Alpha 2, all the same signer |
| Primary phone (Xiaomi 13T) | Still has an earlier candidate (9). **Not yet updated: the phone was not connected.** Plan: `adb install -r` of the Alpha 2 file, no uninstall, no data clearing |

## 3. Feature inventory (status as of Alpha 2)
| Area | AUTO | DEVICE | INDEP | MOCK | GENUINE | Notes |
|---|---|---|---|---|---|---|
| Welcome, Create account, Sign in, Explore first | yes (input rules, routing) | **yes** (12X fresh install, owner) | no | | | New in Alpha 2 |
| Registration, sign-in, sessions, password change | yes | yes | no | | | Email/username/code inputs trimmed; passwords never altered |
| Guest use then converting to an account | yes (upgrade/routing) | **yes** (12X, owner) | no | | | Guest history preserved |
| Health Connect steps, goal, streak, records, achievements | yes (fitness audit) | yes | no | | | No-data vs zero distinguished; dashes for no data |
| Step access: deny, recover via settings, grant, revoke | partly (permission store, state logic) | **yes** (12X, owner) | no | | | Allow button shows Android dialog or opens Health Connect settings; same panel on Home, Activity, Challenges, races, Settings |
| Offline behaviour | yes (never signs out on connection error) | **yes** (12X, owner) | no | | | |
| Social step sharing (gated by step access) | yes | **yes** (12X, owner) | no | | | Sharing pauses without access; history kept |
| Friends (search, requests, privacy, week view) | yes (API) | row visible; flow not fully device-run | no | | | Needs a second person |
| Communities (create, join, goals, milestones, remove member) | yes | partly | no | | | Ownership transfer **not implemented** |
| Free (ordinary) challenges, completion, streak challenges | yes | yes (owner tap-through, candidate 6-7) | no | | | |
| Friendly Race / Team Sprint (backend) | yes (ties, delayed sync, finality, one phone one team slot, removed member) | no | no | | | Backend-only; no two-device run |
| Sponsored campaigns, guaranteed places, milestones | yes | restricted demo | no | API journeys on fixtures | one live campaign (see section 7) | Ranked/team reward models planned, not built |
| Sponsor builder, dashboard, drafts, cancel unfunded | yes | partly | no | | | |
| Evidence review (72-hour policy), claim deadline | yes | used live once | no | | yes (one payout) | Human review, not proof of walking |
| Walk Wallet (deposit, fund, claim, withdraw, history) | yes | yes (restricted accounts) | no | | yes | Custodial testnet, allow-listed only |
| Account isolation on a shared phone | yes (integration test with real client + real backend) | not repeated by hand | no | | | See section 8 |
| Upgrade Alpha 1 to Alpha 2 | **yes** (`tests/upgrade.test.cjs`) | **yes** (12X, signed-in account) | no | | | |
| Public website + download page | | yes | no | | | Laptop-hosted |

## 4. Major changes since development began (summary; per-phase detail in the audit)
- 2 Dec: Expo starter commit only. From 7 Dec: secure platform, backend, Fiber client, challenges, accounts. 7-8 Dec: fitness experience, Fiber sponsored challenge, human-review evidence, first APK. 9 Dec: wallet, communities, friends, social sharing, sponsor campaigns, reserved places, milestones, claims; Alpha 1 published. 10 Dec: candidates 4-11, allocation fairness, review/claim deadlines, isolation fixes, fixture environment, Health Connect rework, welcome and permission flows, Alpha 2.
- 126 commits at the time of writing, 17 checkpoint tags (list in section 13).

## 5. Confirmed bugs and fixes (symptom, root cause, fix, evidence)
1. **Home/Profile showed the wrong account name:** screens read the local profile. Now use the signed-in account. DEVICE.
2. **Activity "Could not refresh from Health Connect":** three screens synced at once. Single-flight sync gate with one queued follow-up. DEVICE, AUTO (gate).
3. **Achievements "0 of 0", invisible dark-mode placeholders, stale sign-in link:** fixed. DEVICE.
4. **Withdrawal shown as "reserved" after payment; withdrawal/payout recovery after Fiber success + database failure:** fixed with tests. AUTO, DEVICE.
5. **List and detail disagreed on challenge completion; "1 / [ACTIVITY TOTAL REDACTED]" on a streak:** one loader and one calculator; unit from status model. AUTO.
6. **Sharing contradiction ("you're sharing" with no steps):** server could not know which phone asked; client now combines sharing state and device link. AUTO partly.
7. **Account isolation:** a slow response from account A could land on account B on a shared phone. Fixed (request-generation guard, token set before generation bump, tabs rebuilt per account, inner screens dismissed). AUTO integration test; reproduced against pre-guard client code. Which exact commit built Alpha 1 was not verified; assume Alpha 1 can show it.
8. **Missing data shown as [ACTIVITY TOTAL REDACTED] (Health Connect):** the React Native wrapper converts a null aggregate to 0. Days are now stored only when `dataOrigins` proves records exist; vanished data returns to "no data". AUTO; limited device confirmation.
9. **Fresh-install findings (candidate 9 on the 12X):** onboarding was developer-flavoured and hid the account; permission changes not re-checked; Social stuck on "Loading" offline; guest community creation silently local. Fixed in candidates 10-11 (welcome screen, progressive authentication, shared permission status, offline state). DEVICE (owner, ten scenarios).
10. **Candidate 10 findings:** (a) a trailing space left Create account disabled with no explanation: inputs are now normalised (email trimmed and lower-cased, username trimmed and lower-cased with leading @ removed, invitation codes stripped of whitespace, passwords never touched), button always usable with a plain-language message. AUTO. (b) The sharing switch turned on without step access: it no longer turns on without access, shows "Connect your activity" with Connect Health Connect / Not now, and pauses (keeping history) if access is revoked. AUTO partly; DEVICE (owner). (c) **"Allow step access" did nothing:** root cause was state updated in a different screen's hook instance plus the request going through the sync gate, and Android not showing the dialog after repeated denials. Fix: one shared permission store, request separated from sync, a watchdog that detects "no dialog appeared" and opens Health Connect settings with an explanation. DEVICE (owner, 12X). Not captured in a logcat trace.
11. **Upgrade concern (12X, first attempt):** the app showed the welcome screen after the update. Investigation: that Alpha 1 install was never signed in (server logged no sign-in; Alpha 1's Settings said "Sign in or create an account") and only had a typed local profile; the reason the profile was not found is **not proven**. A repeat with a fully set-up Alpha 1 (local profile, goal 5,000, signed in as @sly, [ACTIVITY TOTAL REDACTED]) kept everything. Alpha 1 vs candidate 11 code: storage keys, the profile table and the startup rule are unchanged; the only schema change is `CREATE TABLE IF NOT EXISTS sponsor_drafts`. Regression test `tests/upgrade.test.cjs`.
12. **Clean-checkout install failed (found by the README test):** `npm ci` refused the lockfile because it was generated without optional peer dependencies. Fixed with `.npmrc` (`legacy-peer-deps=true`) and a README step.

## 6. Fitness and Health Connect audit
Detail in `HEALTH_CONNECT_AUDIT.md`. Key rules: steps come from Health Connect aggregates with the user's permission, read-only; a day with no contributing records is "no data", never 0 (chart shows a dashed stub); history persists per day with the goal that applied that day (goal changes do not rewrite the past); sync is single-flight, rate-limited when automatic and immediate when manual; permission is re-read from Health Connect on every foreground and before activity-dependent actions; one status model (connected / no activity yet / permission required / access revoked / unavailable / sync failed) shared by Home, Activity, Challenges, races, Social and Settings. Distance and energy are estimates from steps and labelled "estimated". Not done: hourly activity audit and historical-goal audit on device; Day/Month/Year views not re-inspected this phase.

## 7. Challenges, campaigns, wallet and Fiber
- **Ordinary challenges:** free, no wallet; progress is recomputed from stored history (completion permanent, expiry handled, streak challenges in days).
- **Sponsored campaigns:** fixed reward per finisher with optional maximum rewarded; milestone campaigns (cumulative or highest-only, up to 10 targets); guaranteed places reserved at join; per-participant reserved/claimed/released accounting; 72-hour review deadline with escalation states; effective claim deadline = later of the campaign claim-deadline day and 72 hours after the last approval; campaign cannot close with pending evidence. No administrative reviewer is configured in the live policy (owner decision pending). Ranked, first-finisher and team rewards: **planned**. Campaign artwork/visibility: **planned**. Ownership transfer of activity between accounts: **not implemented** (documented honestly in the app).
- **Genuine Fiber evidence (public identifiers in `FIBER_TESTNET_PAYMENT_PROOF.md`):** 1 CKB direct payment (6 Dec); backend-created sponsor funding (7 Dec); "Walk Together: 10K Steps" funding (8 Dec); first reward payout Node B to Node A with replay/duplicate checks (9 Dec); one wallet deposit credited and one withdrawal paid over Fiber. All with our own two nodes (Node A 127.0.0.1:8227, Node B 127.0.0.1:8237), one channel, `ChannelReady`, no channel opened since.
[PERSONAL ACTIVITY DETAILS REMOVED]
- **Internal accounting, not Fiber:** reward and milestone credits into the Walk Wallet.

### Financial reconciliation (read-only, 2026-12-10; no funds moved)
| Check | Result |
|---|---|
| Ledger sum of all entries | 0 (double-entry balanced) |
| Wallet balances | one user available 1 CKB; withdrawing 0; campaign escrow 0; external:fiber net -1 CKB |
| Wallet transactions | campaign funding external 1, deposit 1 (credited), reward credit 1, withdrawal paid 1 (+1 reserve entry) |
| Pending deposits | 2 requests unpaid; not counted as money |
| Fiber channel (both nodes) | `ChannelReady`; Node B (backing) local 3 CKB / remote 396; Node A local 396 / remote 3 |
| Backing vs liabilities | 3 CKB backing vs 1 CKB owed: 2 CKB operational liquidity |
| Sponsor allowance | 2 CKB lifetime cap, 2 CKB allocated across two 1 CKB campaigns; **not raised**; new campaigns are refused until the host raises it |
Note: an earlier "4 vs 2" figure in a previous report was a stale snapshot taken while a withdrawal settled; no discrepancy existed.

## 8. Account isolation
Server: a second account sees an empty wallet, no history, no claims and cannot read another account's transactions (AUTO). Client: `tests/isolation.test.cjs` runs the real request code against the real backend with simulated slow network (wallet, challenges, communities, friends, profile, claims, sharing reads; sign-out during a request; A-B-A-B switching; session expiry; failing request). Mutation check: without the guard the test fails. Phone storage holds the session token, an install id and the local fitness database only. Repeated on-device switching by hand is **not** tested. Sign-in and token safeguards: tokens are server-side hashed sessions with expiry; a 401 clears only the token; connection errors never sign out.

## 9. Test totals (all on 2026-12-10, run from the working tree; clean-clone run recorded in the checklist)
| Suite | Result |
|---|---|
| Backend (`node --test backend/test/*.test.mjs`) | **83 tests, 83 pass, 0 fail** (service 32, claims regression 30, HTTP 7, campaign rules 5, attestation 3, others) |
| Domain, insights/fitness audit, sync gate, input normalisation, free-challenge lifecycle, contrast, achievements dates, sharing binding, account epoch, invoice normalisation | all named assertion groups pass |
| QR round trip | passes |
| Account isolation integration | passes |
| Alpha 1 to current upgrade | passes |
| `npx tsc --noEmit`, `npx expo lint` | clean |
No UI-automation suite exists (taps are not scriptable on the Xiaomi phones: `adb` input injection is blocked and was not bypassed).

## 10. Physical-device results
**Xiaomi 12X (2112123AG, Android 13, second phone), owner-performed, candidate 11 fresh install: PASS on all ten:** welcome screen, registration, permission denial, permission recovery, social sharing, successful connection, permission revocation, offline experience, guest experience, guest conversion.
**Alpha 1 to candidate 11 upgrade (12X): PASS** with account, local profile, goal, steps, achievements and community retained (screenshots in `artifacts/shots/dev12/`, evidence in the checklist). The earlier candidate 9 upgrade (registered account in Alpha 1) also passed and is recorded separately; it is not counted for candidate 11.
**Xiaomi 13T (primary phone):** candidate 8/9 installed over the existing app earlier and verified to open; the Alpha 2 update is pending. Not done: the new permission flow was verified by the owner on the 12X (Android 13) only; it has not been checked on Android 14+ (the 13T's Android version was not recorded here) or on the 13T.
**Emulator:** not used. Image download (`C:\Users\[LOCAL USER PATH REDACTED]\emu-dl\x86_64-34_r14.zip`) was started and is resumable but not verified or unpacked; no longer a release prerequisite.

## 11. Visual and accessibility findings
Done: text contrast tokens raised and unit-tested (4.5:1 on light surfaces); Challenges page rebuilt; Social card overflow fixed; welcome and permission panels designed for plain language. **Not done:** a full per-screen audit in dark theme, large-font, narrow-screen, keyboard and touch-target checks; screen-reader labels were added on new controls but not reviewed with TalkBack.

## 12. Independent tester results
**None.** `TESTER_MESSAGE.md` (forwardable message with the verified Alpha 2 link), `TESTER_CHECKLIST.md` (11 areas) and `TESTER_FEEDBACK.md` (collection file) are ready. The owner's two phones and the fixture accounts are not counted. No adoption, interview or revenue figures exist or are claimed.

## 13. Git commits and checkpoints
126 commits on `feature/walk-1.4-product` (main is the PR base). Key commits: `1cd8805` Expo starter (2 Dec); `731e22a` first Walk platform (7 Dec); `095c584` Alpha 1 published; `95b7ed7` welcome/progressive auth; `5c97677` shared permission store and input normalisation; `da9165e` upgrade regression test; Alpha 2 publish commit after it. Tags: `verified-fiber-731e22a`, `checkpoint-rc-1.3.0-pre-device`, `checkpoint-dev9-20261209`, `checkpoint-sprint-claim-20261209`, `checkpoint-alpha1-published-20261210`, `checkpoint-alpha2-candidate4` to `candidate11-20261210`, `checkpoint-pre-candidate9/10/11-20261210`, `checkpoint-alpha2-published-20261210`. History was not altered.

## 14. Submission preparation
`SUBMISSION_PACKAGE.md` (description, problem, audience, competitors, market, business model, acquisition, architecture, Fiber explanation, genuine evidence, reward architecture, custody disclosures, video script, roadmap, judge instructions, checklist), `README.md` (re-tested from a clean clone, see checklist), `SUBMISSION_REQUIREMENTS.md`, `ELIGIBILITY_TIMELINE.md`, `MARKET_RESEARCH.md`, `HOSTING_OPTIONS.md`, `LIMITATIONS_AND_ROADMAP.md`. Video not recorded.

## 15. Known limitations
Custodial testnet wallet for allow-listed accounts; debug-signed APK; hosting on one laptop behind Tailscale Funnel (down when the laptop sleeps); activity authenticity on testnet is human-reviewed and Health Connect alone cannot prove walking; production verification fails closed; arm64 only, Android 9+; no iOS; no independent users; versionCode unchanged between Alpha 1 and Alpha 2; Friends, Friendly Race and Team Sprint have never run with two real people; campaign artwork, ranked/team rewards and ownership transfer are not built.

## 16. Remaining blockers and owner decisions
1. **Recruit independent testers now** (send `TESTER_MESSAGE.md`); log feedback in `TESTER_FEEDBACK.md`.
2. Plug in the Xiaomi 13T so Alpha 2 can be installed over it.
3. Confirm the "new project" rule with the organisers (owner sends; complete the bracketed sentence truthfully).
4. Hosting: laptop vs a small always-on VPS (about USD 20-25/month researched; nothing purchased). The endpoint is baked into the APK, so changing the URL means a new build.
5. Team name and members; AI allowance claim; judge repository access; record the demo video in the owner's own voice.
6. Whether to add an administrative reviewer to the live review policy (not changed).
7. Optional: raising the sponsor allowance (not done; needs approval).

## 17. Recommended next actions
1. Send the tester message today and watch the first two or three installs closely.
2. Update the 13T; run the two-person Friends/community/race journey with a real friend.
3. Fix only critical issues testers hit; no new features before feedback (rule from the owner).
4. Finish the visual/accessibility pass and record the demo video.
5. Rewrite the submission narrative in the owner's own words and rehearse the defence of the architecture and the real-vs-mock boundary.
