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

- Fresh `:app:assembleRelease` Gradle job: in progress at record creation; it had reached native CMake configuration for `arm64-v8a` and was waiting on a remote dependency download. No APK has been accepted from a prior build as the fresh candidate.
- APK path and filename: pending build completion.
- SHA-256 and byte size: pending.
- APK signature verification and embedded-hostname check: pending.
- Authorized Xiaomi `2306EPN60G` is connected in ADB. Existing app data is present under version 1.4.9/versionCode 19. Planned installation is `adb install -r` (no uninstall or data clear); launch and package version check remain pending APK creation.
- Physical verification of all screens and candidate Health Connect synchronization remains pending; previously confirmed Health Connect sync and social flows were on earlier versions, not this candidate.
- Publication: not authorized. Google Drive remains the primary distribution route, and the published APK has not been replaced.

## Scope and limits

This is a test-device release variant, not a production-signed Play/store artifact. No user data is cleared. An APK install/launch alone does not verify every interaction; record any user-assisted phone review separately. No step counts are stored here.
