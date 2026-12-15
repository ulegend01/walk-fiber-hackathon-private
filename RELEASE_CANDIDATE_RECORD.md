# Walk 1.4.11 release candidate record

## Source provenance

- Product branch: `feature/walk-1.4-product`.
- Release source commit in the authoritative checkout: `b3623031148aee17e37425a6094167bbae7046da`.
- Parent: `28d24b38cc791ea0e36c00eaa260f7f1fce9e38c`.
- Version: 1.4.11; Android versionCode/build number 21; package `com.walklab.healthconnect`.
- Challenge feed optimization is in the approved source baseline; it loads shared feeds concurrently and uses a stable refresh callback. No app source was changed in this release-validation pass.
- The sanitized-history copy has rewritten commit IDs. Its `app` tree hash `f4936af2f81396f9760c9828fd9c2d2227a10b0a` matches the release source's `app` tree exactly.

## Build configuration

- Fresh Android `release` variant with the standalone React Native bundle; Metro is not required at runtime.
- API base URL compiled into the bundle: `https://pc.taildc88c4.ts.net`.
- Route checks: HTTPS `/health` returned 200 and unauthenticated `/v1/me` returned 401; the route proxies to Walk API loopback port 8787 only. Fiber RPC ports 8227 and 8237 remain private.
- Candidate signing SHA-256: `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. It matches the existing sideload signing certificate and is a local debug certificate, not production signing.

## Automated source validation

Results are from exact source commit `b3623031148aee17e37425a6094167bbae7046da`:

- `npm test`: 159 passed, 0 failed.
- `npx tsc --noEmit`: passed.
- `npx expo lint`: passed with 16 non-blocking warnings. Two real onboarding lifecycle/hook issues were fixed; remaining warnings concern import ordering, duplicate imports, and unused `formatCkb`.
- `node --no-warnings backend/test-env/site-verify.mjs`: 71 passed in the isolated test environment.
- The app bundle task completed and a local check confirmed it contains the stable HTTPS hostname.

## Artifact and device validation

- Fresh Gradle `:app:assembleRelease` completed successfully in 59m 26s: 525 actionable tasks (401 executed, 124 up to date). The APK is a standalone release-variant build; it does not need Metro.
- Candidate file: `Walk-1.4.11-rc1-20261215.apk` (128,201,278 bytes), SHA-256 `39a8b58aa4fbdc63f435d5c8aca48394facb8e079badb4feb3ab9ff16ee93726`. A provenance JSON sits beside the APK in the local release-candidate folder.
- `aapt` confirms package `com.walklab.healthconnect`, versionName `1.4.11`, versionCode `21`, target SDK 36. `apksigner verify` passed. Certificate SHA-256 is `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, matching the existing sideload certificate. It is a local Android debug certificate, so this artifact is for test/judge sideloading only and is not production signed.
- The standalone JS bundle contains `pc.taildc88c4.ts.net`. HTTPS `/health` returned 200 during candidate validation. The API origin uses the existing stable Tailscale hostname; Fiber RPC ports remain private.
- On Xiaomi 13T, `adb install -r` returned `Success`. Android reports the preexisting `firstInstallTime` unchanged, `versionName=1.4.11`, `versionCode=21`, and `lastUpdateTime` updated on 15 December 2026. `MainActivity` is resumed and the app process is running. The filtered Android crash buffer contained zero entries for Walk at check time.
- Owner-confirmed 1.4.11 device review: Health Connect refresh succeeded; Today, Challenges, Community, You and Settings opened; the existing session remained signed in. No step totals were captured in the release record. This is not a full nested-flow/accessibility test of every challenge, reward or community action.
- Automated source results on exact commit `b3623031148aee17e37425a6094167bbae7046da`: 159 tests passed; TypeScript passed; Expo lint passed with 16 non-blocking warnings; isolated API/site suite 71 passed. No source files were changed for this build.
- Release publication and Google Drive replacement remain unapproved and were not performed.

## Scope and limits

This is a test-device release variant, not a production-signed Play/store artifact. No user data is cleared. An APK install/launch alone does not verify every interaction; record any user-assisted phone review separately. No step counts are stored here.
