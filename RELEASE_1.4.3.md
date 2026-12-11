# Walk 1.4.3 (alpha 3) — release notes

**Published 2026-12-11.** Supersedes 1.4.2, which should no longer be used.

## Why 1.4.3 exists
Release 1.4.2 was published earlier the same day. While auditing it on a real phone, the **Sponsor screen crashed** (`TypeError: invalid argument to BigInt()`). Cause: the open-access default gives every account an *uncapped* sponsor grant, which the server reports as `null` limits; the app tried to convert `null` to a number. Every ordinary sponsor would have crashed on opening "Sponsor a walk". It was not caught by automated tests because the backend returns the right data; the fault was in the screen.

## What changed from 1.4.2
- Sponsor screen and sponsor dashboard handle "no limit" accounts: they say "No sponsor limit on this account. Each campaign must be fully funded with testnet CKB." and no longer crash.
- A screen that fails to render now shows "This screen could not open" with *Try again* and *Back to Home*, instead of closing the whole app.
- Everything else from 1.4.2 (share campaign link, close-campaign-and-recover-funds button, ownership-ticket faucet requests) is unchanged.

## Identity of the published file
| | |
|---|---|
| File | `artifacts/Walk-1.4.3-arm64.apk` (served as `Walk-Android.apk`) |
| Package / version | `com.walklab.healthconnect`, versionName 1.4.3, versionCode 13 |
| Size | 53,949,963 bytes |
| SHA-256 | `086051b679a77080afa106acdc41d6be0dc7237900074a4d4dcc0944e08878c2` |
| Signing certificate SHA-256 | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` (same as Alpha 2 and 1.4.2; an Android *debug* certificate, a known limitation: a proper release key is needed before any store release) |
| Built from | commit "Fix Sponsor screen crash for uncapped sponsor grants … 1.4.3" |

## Checks run on this exact file
- `apksigner verify`: valid, certificate as above; `aapt2`: package/version as above.
- Bundle contains the new strings (no-limit text, error screen, Share this campaign, Close campaign…); only endpoint inside is `[HOSTNAME REDACTED]`; no private keys, fixture endpoints, databases, env/pem/jks files.
[PERSONAL ACTIVITY DETAILS REMOVED]
- Backend suite 128/128.
- Two live campaigns were created and funded from the phone with this build (see `CAMPAIGN_TEST_PLAN.md`).

## Upgrading and rolling back
- Same package, same signature, higher versionCode: installs over Alpha 2 / 1.4.2 and keeps data. The on-phone database schema is unchanged since Alpha 2.
- **Rollback**: Android refuses to install a lower versionCode over a higher one. If 1.4.3 ever needs withdrawing, ship **1.4.4 (versionCode 14)** built from the last good source, not an older number. Keep user data by never uninstalling. Previous APKs are preserved in `artifacts/` and as git tags `release-1.4.0-alpha2` and `checkpoint-release-1.4.2`.
- 1.4.2 users should update; the website now offers 1.4.3.

## Process lesson
1.4.2 was validated mostly through the backend and through screens the owner had already used; the Sponsor screen was never opened with the *new default* uncapped grant on a device. 1.4.3 adds a device route sweep of every screen to the release check.
