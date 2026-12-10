# Isolated campaign test environment

Synthetic only. A separate SQLite database (`backend/test-env/data/fixtures.sqlite`, recreated on every start), a mock Fiber, and accounts at `@fixtures.invalid` (password `fixture-password-1`, a throwaway test value). It never reads the live database, never reaches a Fiber node and moves no real funds. Nothing it shows is evidence of real settlement.

```powershell
node --no-warnings backend/test-env/serve-fixtures.mjs 8788      # loopback only
node --no-warnings backend/test-env/seed-check.mjs               # seeds an in-memory copy and checks the ledger balances
```

Seeded states: fixed reward partly filled; cumulative and highest-only milestone campaigns; all places reserved; incomplete activity; evidence awaiting review, approved and rejected; a claimed reward; an ended and closed campaign with a refundable remainder and an expired entitlement; a created-but-unpaid campaign (cancel/resume flow). Not seeded: uncertain settlement.

Each fixture sponsor has its own 2 CKB allowance in this database only. The real provisioning command (one sponsor, audited) is untouched.

Status: API-verified (a participant sees reached milestones, reserved entitlement and deadline; the sponsor dashboard shows places and milestone counts) and auto-tested (`FIXTURES` test). Not yet shown in the app: that needs a separate development APK pointed at this server (for example through `adb reverse tcp:8788 tcp:8788`) with cleartext HTTP allowed for loopback only.

## Scripted journeys (HTTP, against the running fixture server)
`node --no-warnings backend/test-env/journey.mjs` creates and funds a cumulative and a highest-only campaign (mock funding), joins four walkers into three places, submits and approves activity, claims, tries to close early, and returns unused funds on the seeded ended campaign, printing the ledger sum after each money step. Re-run `serve-fixtures.mjs` first for a fresh database. The fixture server treats every campaign in its own database as eligible for the human-review path; the live policy file is separate and unchanged.
