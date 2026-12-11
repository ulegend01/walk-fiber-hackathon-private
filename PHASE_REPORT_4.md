# Phase report 4 — guest acquisition, public page, faucet receipt, sharing, funnel (2026-12-11)

[PERSONAL ACTIVITY DETAILS REMOVED]

## 1. Summary
Release candidate 1.4.7 (versionCode 17, signed with the same certificate as 1.4.6) fixes the guest campaign journey, redesigns the public page, replaces the contradictory faucet result with one receipt, and rebuilds the share pictures. Candidate file: `artifacts/Walk-1.4.7-arm64.apk`, 54,060,471 bytes, SHA-256 `2c3211b62d5b77aef72504c2195bb6b2035a4474698766182b366400808d4613`. **It is not yet the public download**: the publish step was stopped pending owner approval (see section 10).

## 2. Per-task status
| # | Task | Impl | Auto | Device | Fiber | Notes |
|---|---|---|---|---|---|---|
| 1 | Guest campaign journey | yes | backend 145/145 incl. public API, 401 on private route, unknown/cancelled/upcoming cases | **not yet** | no | App shows a guest view on 401 and remembers the campaign across sign-up. Needs one owner check: sign out, open the link. Fresh-install path and deferred deep linking not built or tested. |
| 2 | Public page redesign | yes | yes | screenshot of live page (artifacts/visual/public-campaign-gentle.png) | no | Preview images generated; WhatsApp rendering not tested (no way to do so here). |
| 3 | Faucet receipt | yes | 12/12 browser journeys (mock) incl. reopen-after-settled | no | mock only | Duplicate/ownership/expiry protections unchanged. Return to Walk button added. Uncertain payments are never resent. |
| 4 | Share cards | yes | tsc, lint | previews for week and campaign checked; QR decoded from the on-screen preview = correct URL | no | Exported PNG file itself NOT inspected: Android keeps it in private cache and the Save option was removed after it hung. Owner step below. |
| 5 | Analytics funnel | yes | yes | no | no | Admin shows campaign-link funnel, download requests by source, sharing attempts. No real independent data yet. |
| 6 | UX audit of every screen | partial | — | route sweeps earlier | — | Not complete; offline, session expiry, keyboard, account switching still unverified on device. |
| 7 | Fiber resources | doc | — | — | — | FIBER_RESOURCES_ASSESSMENT.md. Our nodes already run 0.11.0-rc2. Nothing downloaded. |
| 8 | Hackathon guidance | doc | — | — | — | HACKATHON_REQUIREMENTS_AND_STRATEGY.md. Videos readable by title only. |
| 9 | Validation plan | doc | — | — | — | PRODUCT_VALIDATION_PLAN.md (hypotheses only). |
| 10 | Multi-user lifecycle with independent people | no | — | — | — | No independent participant exists; not simulated. |

## 3. Things the owner must know
- **"New project" rule:** the organisers say only new projects can win. The first commit is 2 Dec 2026, after registration opened (27 Nov) and before the hackathon period (4 Dec). Please confirm eligibility with the organisers.
- AI use must be disclosed in the submission.

## 4. Release checks done on the candidate
Version/versionCode correct; signer certificate unchanged; no private-key or admin-key strings in the bundle; the only local-address string is a library default also present in 1.4.6; API URL is the public one; in-place upgrade over the existing install kept data and ran; Activity, share previews and challenge detail ran with no new crash. Not done: fresh install, guest journey on device, exported image, WhatsApp preview.

## 5. Rollback
Keep `Walk-1.4.6-arm64.apk`; revert `androidApkPath` in `backend/src/server.mjs` and the version, size and checksum in `backend/public/index.html`, then run `backend/restart-api.ps1`. No database change in this release.

## 6. Owner checks (about 5 minutes)
1. In Walk: Settings → sign out; open `https://[HOSTNAME REDACTED]/c/chl_f79d09b8-a67f-4e3d-9743-2b004618dac6` in the browser, tap Open in Walk; you should see the campaign, not "Authentication is required". Tap Create an account to join, sign in, and check you land back on the campaign.
2. On Activity, Share my week → Share → send it to yourself, then send me that file so the exported image can be checked.
