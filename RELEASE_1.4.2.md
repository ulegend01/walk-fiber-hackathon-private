# Walk 1.4.2 (versionCode 12), "Candidate 13"

**Status: built and installed on the owner's Xiaomi 13T as an in-place upgrade (data preserved). NOT yet published.** The public download is still Alpha 2 (1.4.0, versionCode 10, SHA-256 `7f9223e557a5402831e4a75853fa6f75f70fe3c659d6b7ae247f270a2def7664`), kept as the rollback artifact (`artifacts/Walk-1.4.0-alpha2-arm64.apk`).

| | |
|---|---|
| File | `artifacts/Walk-1.4.2-candidate13-arm64.apk` |
| Size | 53,947,675 bytes |
| SHA-256 | `bdf0f9dc1a0980b4c514f760d7db53edebe9171abb0564f056168258a0aa784d` |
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

## Publication checklist (run when approved)
1. `copy artifacts\Walk-1.4.2-candidate13-arm64.apk` to the served path and change `androidApkPath` in `backend/src/server.mjs` (currently the Alpha 2 file).
2. `powershell -File backend\restart-api.ps1`.
3. Download through https://[HOSTNAME REDACTED]/download/android and compare SHA-256 with the table above.
4. Turn on faucet ownership proof: `node backend/src/admin-host-config.mjs policy --ticket true --reason "..."` (Alpha 2 users are then told to update).
5. Update the website text and send `TESTER_MESSAGE.md`.
