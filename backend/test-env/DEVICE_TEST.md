# Trying the fixture campaigns on the phone

1. On the laptop: `node --no-warnings backend/test-env/serve-fixtures.mjs 8788` (leave it running).
2. `adb reverse tcp:8788 tcp:8788` (USB debugging on).
3. Install `artifacts/walk-fixture-dev.apk` (built by `backend/test-env/build-fixture-apk.sh`). It is a separate app named "Walk FIXTURE" with its own data, so it never touches your real Walk. Xiaomi asks you to confirm installing a new app: approve it on the phone.
4. A red banner on every screen says FIXTURE ENVIRONMENT. Sign in with `[EMAIL REDACTED]` or `[EMAIL REDACTED]`, password `fixture-password-1` (throwaway, synthetic).
5. Things to try as a sponsor: dashboard, review pending evidence, close the ended campaign, create and fund a new campaign from the fixture wallet. As a walker: join, view milestones, claim.
Everything here is mock-settled; none of it is evidence of real Fiber payments.
