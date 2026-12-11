# Walk 1.4.2 (versionCode 12), alpha 3: PUBLISHED 2026-12-11

> **Superseded by 1.4.3 (2026-12-11).** 1.4.2 had a crash on the Sponsor screen for accounts with no sponsor limit. See `RELEASE_1.4.3.md`.

**Status: published.** Public URL: https://[HOSTNAME REDACTED]/download/android . Re-downloaded through the public URL and compared: identical. Built from git commit `7c80cd9` (app code); backend serving it is the commit tagged `checkpoint-release-1.4.2`.

| | |
|---|---|
| File | `artifacts/Walk-1.4.2-arm64.apk` |
| Size | 53,948,459 bytes |
| SHA-256 | `4a44d483b2fc06755dd82defb50e240ef1bd3aa413e1505f063d6040e746e08a` |
| Signer certificate SHA-256 | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` (same as Alpha 2; an Android debug certificate: acceptable for sideloaded alpha, not for a store) |
| Embedded API | https://[HOSTNAME REDACTED] (found in the JS bundle) |
| Secret/fixture scan | no `fixture`, `.sqlite`, `.env`, `secret` entries in the APK |

## What changed since Alpha 2
- Recoverable deposit requests (same invoice, QR, amount, expiry), automatic balance refresh, faucet button with ownership ticket.
- Sponsor access and campaign funding from wallet or external Fiber invoice; funding invoice recovery.
- Account isolation on switching accounts; clearer financial errors.
- Health Connect connected / first sync usage events (names only, no health data).
- **New:** "Close campaign and return unused funds" on the Sponsor screen (the backend rules already existed; the app had no button).

## Verified
- In-place upgrade `adb install -r` over the existing install: success, owner's data (name, streak, history, wallet) present, no crash in Walk's log.
- Genuine live journey on this build, run by the owner on the phone: deposit request, faucet (via app ticket), Fiber payment, credited once in 11 seconds, history and receipt present, ledger balanced.
- Backend suite 125/125; admin browser journeys 24/24; faucet browser journeys 11/11 (mock Fiber, isolated).

## Not yet verified on a device
Campaign create/fund/join/evidence/review/claim, milestone claim, withdrawal, close-and-return, friends, communities, light/dark audit. These need the owner's funds or independent phones (see `CAMPAIGN_TEST_PLAN.md`).

## Published steps (done)
1. APK path in `backend/src/server.mjs` now `artifacts/Walk-1.4.2-arm64.apk`; website text and checksum updated; API restarted with a snapshot first.
2. Public download fetched over https: size and SHA-256 match; `aapt2` shows package `com.walklab.healthconnect`, 1.4.2 / 12; signer fac61745…b9c.
3. Faucet ownership proof switched on (`faucetRequireTicket: true`), recorded as a host-cli policy change.
4. The installed copy on the owner's 13T was pulled and hashed: identical to the public file.

## Scan result
No private keys, fixture strings, database or key files, or cloudflare/test endpoints in the APK. The only `localhost` strings are the app's own URL-safety regexes and React Native's default dev-server constant; the only server address is [HOSTNAME REDACTED].

## Upgrade safety
[PERSONAL ACTIVITY DETAILS REMOVED]

## Rollback strategy (Android refuses a lower versionCode over a higher one)
- **Never** ask users to uninstall: that deletes their local history.
- If 1.4.2 has a serious fault, build a **corrective release with a higher versionCode** (1.4.3, versionCode 13) from the last good source, so it installs over 1.4.2 and keeps data: check out tag `release-1.4.0-alpha2` (or the fixed 1.4.2 commit) in a separate worktree, set `versionCode 13`/`versionName 1.4.3` in `app.json` and `android/app/build.gradle`, build with the same signing key, publish it the same way.
- Backend side: faucet ownership proof can be turned off instantly (`admin-host-config.mjs policy --ticket false`); every deploy has a pre-deploy database snapshot; the Alpha 2 APK stays at `artifacts/Walk-1.4.0-alpha2-arm64.apk` (not served).
