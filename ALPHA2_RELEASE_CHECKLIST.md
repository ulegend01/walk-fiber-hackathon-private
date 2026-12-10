# Alpha 2 release checklist (status 2026-12-10, candidate 9)

Public Alpha 1 stays available as the recoverable release. Nothing below publishes anything.
Candidate under test: `artifacts/walk-alpha2-candidate9.apk`, SHA-256 `fbacdacb0ec372be5981f52d1df678b997dfaab782e0ee6095703f084622410b` (ARM64 release, tag `checkpoint-alpha2-candidate9-20261210`).

| Gate | Status | Evidence / kind |
|---|---|---|
| Full automated suite | PASS | 83 backend tests + domain, QR, isolation tests; tsc and lint clean (automated) |
| Account isolation | Auto-tested | real client code vs real backend with slow/failing network; inner screens close on account change. Not tested on a second device |
| Authentication / registration / onboarding | Auto (API) + owner use on phone | no fresh-install UI run yet |
| Health Connect integration | Code + Auto for logic | no-data vs zero via dataOrigins, sync gate; revoked-permission/edit/delete NOT run against real Health Connect |
| Personal fitness accuracy | Auto | HEALTH_CONNECT_AUDIT.md |
| Challenge lifecycle consistency | Auto; partly owner-verified | |
| Core friends / communities | Auto (API); Friends row seen on phone | member-removal UI not seen on a device |
| Financial access restrictions + accounting | Auto (mock Fiber) | claims-regression suite; live ledger untouched |
| APK signature | PASS | debug key, cert SHA-256 fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c, same as Alpha 1 lineage |
| Full checksum | PASS | above |
| Embedded endpoint | PASS | bundle contains https://[HOSTNAME REDACTED] |
| No fixture credentials/config in release | PASS | scan of the unpacked APK (bundle, dex, assets): no `fixture-password`, no `fixtures.invalid`, no 127.0.0.1:8788; no private-key, AWS, GitHub or API-key patterns. Two benign string hits: a UI-library identifier prefix in the JS bundle and the standard emulator host alias inside a library dex. Tracked-source scan also clean |
| Upgrade over the published Alpha 1 file | NOT done | candidate 9 was installed over the owner's existing app (upgrade evidence of a kind), but the published Alpha 1 APK itself was not the starting point |
| Fresh install | NOT done | needs a clean device; see blocker |
| Release notes | Todo | |
| Public download check | Todo | after publishing: download from the public page and compare SHA-256 |

## Emulator blocker (diagnosed)
- x86-64 Android 14 image `system-images;android-34;google_apis;x86_64` (~1 GB). Disk 122 GB free; RAM ~15 GB total (only ~2 GB free at the time); CPU Intel i7-8650U x86-64; emulator acceleration check: WHPX usable (the Windows Hypervisor Platform is on; the BIOS virtualization flag reads False in WMI but WHPX works).
- The install command (`android sdk install system-images/android-34/google_apis/x86_64`) shows no progress: zero I/O, near-zero CPU, no image files written. The SDK only has `android-sdk-license` accepted; x86 system images need further license(s) (Intel/Google). Accepting SDK licenses is accepting terms on the owner's behalf, so it was not done automatically.
- Fix (owner, 1 minute): run `sdkmanager --sdk_root=C:\Users\[LOCAL USER PATH REDACTED]\AppData\Local\Android\Sdk --licenses` in a terminal and accept; then the install can resume.
- Alternative: a second physical Android phone for fresh-install and upgrade testing.
- An emulator build would be x86_64 and point at the isolated fixture server (`backend/test-env/build-emulator-apk.sh`, built: `artifacts/walk-emulator-x86_64-fixture.apk`). Results from it apply to the app code, **not** to the exact ARM64 release artifact.

### Emulator blocker: corrected diagnosis (later, same day)
- The licence was **not** the cause: the package metadata says it uses `android-sdk-license`, which was already accepted. The SDK's `sdkmanager`/`android` CLI simply hangs without output (also after the owner accepted licences and with the stale 2026-12-03 partial NDK download present).
- Workaround in progress, no duplicate processes: the official image zip (`https://dl.google.com/android/repository/sys-img/google_apis/x86_64-34_r14.zip`, 1.56 GB, SHA-1 `e0f6c9a0691aa27bd597d0deb1bcfdc943ac8ca7` from Google's repository manifest) is downloading with a resumable `curl` to `C:\Users\[LOCAL USER PATH REDACTED]\emu-dl\`. Measured speed about 200 KB/s, so roughly 2 hours. Not unpacked or verified yet.
- RAM: about 2 GB free (Windows memory compression holds ~3 GB; browsers use ~2.5 GB). An emulator needs a 2 GB guest; it will only run well after browsers are closed.
- Decision: emulator is deferred, not a gate. A second physical Android device running the exact ARM64 APK is the preferred fresh-install/upgrade test.

### Physical second device: Xiaomi 12X (2112123AG), Android 13, arm64, Health Connect app present
- **Upgrade from the published Alpha 1: PASS (physical device).** Public download SHA-256 `51dabf67…3928` equals the stored Alpha 1 file; installed on the 12X (md5 matched), owner registered a throwaway account, goal 3,000, [ACTIVITY TOTAL REDACTED]. Candidate 9 (md5 `3e1ec5b2…dc820` = artifact) installed with `adb install -r` (Success). After the upgrade: Walk opens with no crash, still signed in as the same user, goal 3,000, today [ACTIVITY TOTAL REDACTED], 7-day chart intact; days without Health Connect records render as dashed "no data" stubs, not zeros (screenshot `artifacts/shots/dev12/dev2-upgrade-home.png`, taken after confirming Walk was the foreground app).

## Candidate 11 = proposed Alpha 2 (status 2026-12-10, late)
Artifact: `artifacts/walk-alpha2-candidate11.apk`, 53,938,415 bytes, SHA-256 `7f9223e557a5402831e4a75853fa6f75f70fe3c659d6b7ae247f270a2def7664`, md5 `c660e6c3ebb714f450ac905cdec0a4da`, package `com.walklab.healthconnect`, versionName 1.4.0, versionCode 10 (same as Alpha 1: Android accepts a same-version update with the same signer), targetSdk 36, ARM64. Tag `checkpoint-alpha2-candidate11-20261210`.

**Owner-performed physical-device verification (Xiaomi 12X, Android 13, fresh install of candidate 11): all PASS** — welcome screen; registration; permission denial; permission recovery (Allow step access now shows Android's dialog or opens Health Connect settings); social sharing gated by step access; successful connection; permission revocation; offline experience; guest experience; guest conversion. (Performed by the owner by hand; recorded here as reported.)

**Automated / scripted gates (this session):**
| Gate | Result |
|---|---|
| Full regression: 83 backend tests + domain, input, sync-gate, QR, account-isolation tests | PASS, 0 failures |
| `tsc --noEmit`, `expo lint` | clean |
| APK signature | verifies (v2); signer cert SHA-256 `fac61745…3b9c`, the same debug key as Alpha 1 |
| Embedded endpoint | `https://[HOSTNAME REDACTED]` present; no loopback, no 10.0.2.2 fixture URL |
| Secret / fixture scan of the unpacked APK | no private-key, AWS, GitHub-token or `fixture-password` / `fixtures.invalid` / `127.0.0.1:8788` strings; no `usesCleartextTraffic`; benign hits only (a UI-library identifier prefix; the React dev-server string `localhost:8081` that ships in every RN bundle) |
| Financial restriction | server-side allow-list tests pass (wallet and sponsor tools only for authorised testnet accounts); no financial code changed in this release |
| Migrations | no database migration in the app or backend since the last live restart |
| Account isolation | isolation integration test passes; client stale-reply guard and inner-screen dismissal present in this build |
Candidate 9's upgrade evidence is kept separately above and is NOT counted for candidate 11.

## Alpha 1 -> candidate 11 upgrade, second phone (Xiaomi 12X, Android 13) - PASS (2026-12-10)
* Phone state before: exact public Alpha 1 (md5 `094bd86c…a0`, SHA-256 `51dabf67…3928`), fresh install, local profile "Sly", goal 5,000, **signed in as @sly** (server logged the sign-in at 15:22 UTC), [ACTIVITY TOTAL REDACTED] today, 7-day chart, achievements. Screenshots `artifacts/shots/dev12/dev2-alpha1-before-update.png`, `dev2-alpha1-signedin-before.png`.
* Candidate 11 installed with `adb install -r` (no uninstall, no data cleared; first-install time unchanged; installed md5 `c660e6c3…a4da` equals the build).
* After: opened directly on Home ("Hi, Sly", 5,000 goal, [ACTIVITY TOTAL REDACTED], same 7-day chart), profile @sly with 5,000 goal, records and achievements intact, **still signed in** (Social shows the account's community "Waka Jebe" and sharing state), no crash, no keystore/SecureStore/FATAL entries in logcat. Screenshots `dev2-c11-after-update*.png`.
* **Earlier "lost session" run explained:** that Alpha 1 install was never signed in (server logged no sign-in from it; Alpha 1's Settings said "Sign in or create an account") and the 12X showed only a typed local profile. The cause of the missing profile in that first run is not proven; the repeat run with a fully set-up Alpha 1 retained everything. Code diff Alpha 1 vs candidate 11: storage keys (`walk.local-session-id`, `walk.shared-session-token`, `walk.install-id`), the profile table and the startup rule are unchanged; the only schema change is `CREATE TABLE IF NOT EXISTS sponsor_drafts`.
* Automated regression `tests/upgrade.test.cjs` (in `npm test`): runs Alpha 1's real source then the current source over the same SQLite file and secure store; asserts same subject id, profile/goal/handle kept, tracked history and per-day goal kept, new table added, token untouched, no key added or removed, startup routes an existing profile to the app and a fresh id to the welcome screen.
* The earlier candidate 9 upgrade result stays recorded above and is not counted for candidate 11.

## PUBLISHED: Walk 1.4.0 Alpha 2 (2026-12-10, 16:24 UTC restart)
* File served: `artifacts/Walk-1.4.0-alpha2-arm64.apk` = candidate 11, 53,938,415 bytes, SHA-256 `7f9223e557a5402831e4a75853fa6f75f70fe3c659d6b7ae247f270a2def7664`.
* Public URL check: downloaded `https://[HOSTNAME REDACTED]/download/android` (HTTP 200, 53,938,415 bytes), SHA-256 identical to the above, signer `fac61745…3b9c`. Page now says "Walk 1.4.0 alpha 2" with the new size, checksum and upgrade note. Site and `/health` return 200.
* Safe restart: preflight pass, database integrity pass on a copy, snapshot `backend/runtime/walk-restart-20261210-162417.sqlite`, health check pass.
* **Alpha 1 preserved:** `artifacts/Walk-1.4.0-alpha1-arm64.apk` (SHA-256 `51dabf67…3928`) untouched, tag `checkpoint-alpha1-published-20261210`; rollback = point `backend/src/server.mjs` line 34 at it and run `backend/restart-api.ps1`. Alpha 2 tag: `checkpoint-alpha2-published-20261210`.
* Version note: Alpha 2 keeps versionCode 10 / versionName 1.4.0 (same as Alpha 1; Android updates in place because signer and package match). **The next release must use versionCode 11 or higher.**

## README tested from a clean checkout (2026-12-10)
Fresh `git clone` of commit after `.npmrc` fix, then exactly the README steps: `npm ci` (0 errors), `cd backend && node --test test/*.test.mjs` (83 pass), `npm test` (all domain, QR, isolation, upgrade assertion groups and 83 backend tests pass), `npx tsc --noEmit` (clean), `npx expo lint` (clean). **The first attempt failed**: `npm ci` rejected the lockfile because it was generated without optional peer dependencies; fixed by adding `.npmrc` (`legacy-peer-deps=true`) and a README install step. Not tested from clean: the Android build (`expo prebuild` + gradle) and running the API against a Fiber node.

## Primary phone (Xiaomi 13T)
Not updated: the phone was not connected (only the Xiaomi 12X was visible to `adb`). Plan when connected: confirm device model, then `adb install -r artifacts/Walk-1.4.0-alpha2-arm64.apk` (no uninstall, no data clearing), verify the installed file's md5 and that accounts, goals and history are intact.

## Primary phone (Xiaomi 13T, model 2306EPN60G, Android 16): Alpha 2 installed over the existing app (2026-12-10, 16:48)
Before: candidate 9 (md5 `3e1ec5b2…8dc820`), first install 2026-12-07. `adb install -r artifacts/Walk-1.4.0-alpha2-arm64.apk` -> Success; first-install time unchanged (not a reinstall); installed md5 `c660e6c3ebb714f450ac905cdec0a4da` equals the published file. No uninstall, no data cleared. After launch (Walk verified as the foreground app before capture): opens straight on Home as "Hi, [ACCOUNT IDENTIFIER REDACTED]", [ACTIVITY TOTAL REDACTED] today, 8-day streak, goal 2,000, 7-day history intact, wallet shortcut with its attention dot present, no crash. Screenshot `artifacts/shots/primary-13t-alpha2-home.png`. Accounts, communities, challenges, wallet and rewards were not touched by the install; only Home was inspected, the other screens were not re-checked. This supersedes the "pending" note above.
