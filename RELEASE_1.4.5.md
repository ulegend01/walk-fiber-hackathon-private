# Walk 1.4.5 (alpha 4) — staged, NOT yet published

[PERSONAL ACTIVITY DETAILS REMOVED]

| Item | Value |
|---|---|
| Package | com.walklab.healthconnect, versionCode 15, versionName 1.4.5 |
| File | `artifacts/Walk-1.4.5-arm64.apk` (54,039,703 bytes) |
| SHA-256 | `f77f95696367961ca2e41788be30b076e3aa6f243bc368ab2c1b7e235a4c6bff` |
| Signature | apksigner verifies; certificate SHA-256 `fac61745…3b9c` (same as Alpha 2, so updates install over earlier alphas) |
| New native modules | `react-native-view-shot` 5.1.0, `expo-sharing` ~57.0.27 (needs this APK; not available through an over-the-air update) |
| Bundle scan | no 127.0.0.1 address, no private key markers |

## Backend (already live; deployed with the safe restart script, snapshot taken)
- **Walk Admin Overview fix.** Root cause: an admin tab opened *before* an update keeps running its old script against the updated API, and misread the changed responses (`Cannot read properties of undefined (reading 'slice')`). Reproduced by running the previous script against the new API on a consistent copy of live data. The current script and API render every range × cohort (29 of 29 views) on that copy. Fix: pages and API now carry a build id; a mismatch shows "Please reload" instead of an error. Regression: `tools/admin-e2e/overview-journey.mjs` (browser, live-data copy) and a backend test for empty/historical data. Admin remains loopback-only (public URL answers 404).
- **Reward pool.** `reward_pool` on campaign detail, list cards, Manage and the public page: places × max per person, from exact integers, plus reserved, distributed, remaining, funding and unallocated. Gentle walk station: pool 4.8 CKB, funding 5.325 CKB, unallocated 0.525 CKB (configuration untouched).
- **Cover artwork.** `cover` field (six built-in templates), editable through Manage at any time because it cannot affect money; recorded in the change history.

## App (in the staged APK; not yet device-tested)
- Sponsored campaign cards: cover, name, organiser, status, total rewards, "up to X each", places left, goal, dates. Personal and community cards stay compact.
- Campaign detail as an event page: total rewards, personal earning potential, join availability (reasons when upcoming/full/exhausted), requirements, dates, milestones, then progress.
- Funding success and Manage show pool vs funding vs unallocated; Manage has the cover picker.
- Share images drawn on the phone, handed to Android's share sheet only when the person taps Share: sponsored campaign (name, pool, per-person, places, goal, dates, QR + link), daily steps, personal best, goal streak, reached milestone, completed personal challenge. No balances, e-mail or health history. Nothing is posted automatically.

## Not done
- Uploading your own cover image (planned; needs moderation and storage decisions).
- Share cards for community milestones and rewards earned beyond the milestone card.
- Device verification of everything under "App", dark mode, large fonts.
