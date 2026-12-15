# Walk 1.4.11 release validation — 15 December 2026

## Candidate

- Source: isolated commit `b3623031148aee17e37425a6094167bbae7046da`; app tree `f4936af2f81396f9760c9828fd9c2d2227a10b0a`. Package `com.walklab.healthconnect`, versionCode 21.
- ARM64 candidate: `Walk-1.4.11-arm64-rc2-20261215.apk`, 54,301,312 bytes, SHA-256 `3670ccca6e71e976d05fa7e8f043f690324e892e866bb63a1f73da86062b12df`. Built with `:app:assembleRelease -PreactNativeArchitectures=arm64-v8a`; Gradle succeeded. Stable HTTPS API URL confirmed in the bundle. No publication.
- The 128,201,278-byte rc1 included ARM64, ARMv7, x86 and x86_64. The extra native libraries occupy 73,329,100 bytes. ZIP envelope overhead accounts for another 570,828 bytes of the delta; other entries net −13,433 bytes. Both ARM64 builds contain 23 libraries totalling 25,699,552 bytes; six differ by content between versions. Assets and DEX sizes are comparable. The published 1.4.10 is ARM64 only, 54,314,783 bytes.
- Candidate source previously passed 159 automated tests, TypeScript and lint (zero errors, 16 warnings). The earlier universal candidate was installed in place on the owner's phone; the owner confirmed existing sign-in, Health Connect sync and main screens. The ARM64 candidate has not yet been installed or checked on the phone. Nested challenge and reward screens remain pending device validation.

## Signing and upgrade compatibility

The published 1.4.10 and both 1.4.11 candidates have the same certificate SHA-256: `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. The generated Android release build currently uses the debug signing configuration. Matching package and certificate and a higher versionCode allow an in-place update; the earlier device update preserved data. This signer is not suitable as a long-term production key without a key custody review.

Keep the existing key secured for compatible updates while deciding the production distribution path. A new unrelated key cannot directly update existing sideloaded installations. For Play, review app signing key ownership and upload key separation before enrollment. Any key rotation requires the old key, a valid signing lineage and device-version compatibility testing; otherwise plan a separate installation and explicit data migration. Do not change the certificate until the owner approves the strategy. See Android's official app signing and apksigner guidance.

References: [Android app signing](https://developer.android.com/studio/publish/app-signing), [apksigner](https://developer.android.com/tools/apksigner).

## Remaining device checks

On an authorized test phone, open Challenges, a challenge detail, its reward status and Reward history; return through each screen and check errors and back navigation. Do not submit a claim or initiate a payment. Verify the ARM64 update with `adb install -r` only when its version and signer are confirmed; record launch and retained sign-in without collecting health values. Device availability is required.
