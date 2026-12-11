# Phase report 3: validation and stabilisation (2026-12-11)

## 1. Current public release
Walk 1.4.6 alpha 5 (see `RELEASE_1.4.6.md`). Backend deployed with the safe restart script; admin remains loopback-only.

## 2. Newly verified functionality
Physical device (owner's Xiaomi 13T, Walk-only reads): 1.4.5/1.4.6 screens open without crash (challenges, detail, Manage, funding, activity, sponsor dashboard, wallet, community, profile, settings). Discover shows sponsored cards with cover, organiser, total rewards, up to X each, places left, goal, dates. Campaign detail shows the event summary (Gentle walk station: 4.8 CKB, up to 1.6 CKB, 3 of 3 places). All six cover templates render in the picker. A cover change on Quick Walk went through Review, Apply and the change history with a funding delta of 0. Campaign share preview renders; the QR in the on-screen preview decodes to `https://[HOSTNAME REDACTED]/c/chl_f79d09b8-…` (the correct campaign); the Android chooser opens. Daily steps, personal best and streak share previews render. Large system font (1.6): layout readable, one clipped value found and fixed.
Not verifiable here: the exported PNG file itself (the release app's cache is not readable without debug access; the QR and card were checked in the preview that is captured), sending to WhatsApp/X/Instagram, and the community-milestone and personal-record cards (not built; documented as planned).

## 3. Bugs found and resolved
- Admin Overview "reading 'slice'": stale open tab against a newer API; fixed with a build handshake (tests: 29 browser checks over a live-data copy, 1 backend).
- "up to X" clipped at large fonts; duplicate dates in hero (fixed in 1.4.6).
- Database copies were once a day (up to 24 h of financial events at risk); now hourly.
- My own screenshot once captured the status bar and an unrelated floating widget; it was deleted immediately and later checks used cropped Walk-only regions.

## 4. Remaining product gaps
Own cover upload, community-milestone and personal-record cards, Friendly Race/Team Sprint only in developer screens, dark appearance (the app is light-only by design; on the phone's system dark mode Walk stays light and readable). Not exercised on the device: offline, slow network, session expiry, account switching, permission revocation and recovery, keyboard obstruction, large-font on every screen. These remain open; automated tests cover server-side behaviour only.

## 5. Admin and analytics verification
24 of 24 admin browser journeys pass (mock Fiber, isolated instance); Overview renders every range and cohort on a copy of live data. Analytics separate registered accounts, active/returning users (event-based, with coverage notes), cohorts (founder, independent, developer, synthetic, unclassified), downloads as link visits not installs, campaigns, funding, participation, rewards, feedback. Installations are not measurable. Heartbeat/health polling is not counted as activity. Two feedback items are open: the owner's (1.4.3) and one from `[ACCOUNT IDENTIFIER REDACTED]` (1.4.4, "more features"). The feedback lifecycle (open, triaged, notes) exists in Walk Admin. The owner's open browser tab will ask for a reload once; I could not open the owner's session itself.

## 6. Campaign and wallet reconciliation
Gentle walk station amendment audited: revision `rev_be8ba87b…` by account `[ACCOUNT IDENTIFIER REDACTED]` (session-authenticated), summary "Budget increased to 5.3252 CKB", wallet debit −0.0002 CKB on `user:[ACCOUNT IDENTIFIER REDACTED]:available`, escrow credit +0.0002, audit event `campaign.amended` at 09:50:25Z, idempotency key tied to the revision. Nothing was reversed or moved. Confirmed: funding 5.3252 CKB, distributable pool 4.8 CKB (3 × 1.6), unallocated 0.5252 CKB, max individual 1.6 CKB, 3 places. Escrow equals funding; whole-ledger sum is 0. Quick Walk got a cover-only revision (0 funding change).

## 7. Faucet operations
Unchanged: ownership tickets required, 7 settled requests (27.325 CKB) all the owner's account. See `FAUCET_OPERATIONS.md`.

## 8. Independent tester results
Honest count: no verified independent testers. Accounts `[ACCOUNT IDENTIFIER REDACTED]`, `sly`, `[ACCOUNT OR DEVICE IDENTIFIER REDACTED]` are not the owner's account but are unclassified; `[ACCOUNT IDENTIFIER REDACTED]` joined Step Ladder and sent feedback on 1.4.4 (a real signal, not confirmed as independent). Classify them in Admin → Users if you know them. Kit: `TESTER_KIT.md`; step-by-step campaign checks: `CAMPAIGN_TEST_PLAN.md` (requires real participants for join, walking, evidence, sponsor review, claims).

## 9. Infrastructure readiness
Restore test in isolation passed (integrity ok, ledger sum 0, counts consistent). Hourly backups live. `OPERATIONS_CHECKLIST.md` is the one-page health view. Not done: start at boot before sign-in (proposal in `AVAILABILITY.md`; not applied; no reboot without approval); hosting and liquidity plan remain in `HOSTING_OPTIONS.md`.

## 10. Test evidence and submission readiness
Automated: 144 backend tests, 24 admin journeys, 12 faucet journeys (mock Fiber), 29 Overview checks, TypeScript clean, lint 0 errors. Device: as in section 2. Independent: none confirmed. Submission: `SUBMISSION_PACKAGE_FINAL.md` is a complete fact sheet; missing are the demo video and genuine independent-user evidence.
