# Walk: current state (authoritative)

Updated 2026-12-11 (second pass). Older reports are history; where they disagree, this file wins. Hackathon deadline 18 Dec 2026 23:59 UTC, feature freeze 15 Dec, submission target 17 Dec.

## 1. Public release
Walk **1.4.8 alpha 7** (versionCode 18, PUBLISHED 11 Dec 2026 20:51 local), `artifacts/Walk-1.4.8-arm64.apk`, 54,298,099 bytes, SHA-256 `87cc1aa175f0ddd32ca6aacb3383f728eb7833088a1a0556c6b0d932f0d5d750`, signer `fac61745…3b9c`, tag `release-1.4.8`. Previous: Walk **1.4.7 alpha 6** (versionCode 17). `artifacts/Walk-1.4.7-arm64.apk`, 54,060,471 bytes, SHA-256 `2c3211b62d5b77aef72504c2195bb6b2035a4474698766182b366400808d4613`. Tag `checkpoint-release-1.4.7`. The public download served the same bytes when verified on 2026-12-11. Rollback: `ROLLBACK.md` (roll forward with a higher versionCode).

## 2. Development candidate
[PERSONAL ACTIVITY DETAILS REMOVED]

## 3. Feature inventory (high level)
Health Connect step reading and local history; Activity (day, week, hour); goals, streaks, best day, achievements; communities with daily-step sharing and rankings; friends; free challenges; sponsored campaigns (create, fund, join, milestones, evidence submission, human review, claims); custodial test-CKB wallet (deposit via Fiber invoice, withdraw, ledger); faucet; public campaign page `/c/<id>` with Open Graph previews; guest browsing of campaigns; analytics funnels and Walk Admin (loopback only); sharing pictures. Detail: `FEATURE_INVENTORY.md`, `SHARING_INVENTORY.md`.

## 4. Known bugs and limitations
* No deferred deep linking: someone who installs Walk after tapping a link must reopen the link (the public page says so).
* Activity verification is human review, not proof of walking (`EVIDENCE_AUDIT.md`).
* Review screen redesign has not been exercised on a device (no pending submission).
* Activity verification at hundreds of participants still needs a human per submission.
* Saving a picture asks for a storage permission on Android 9 and below only; not tested on such a phone.
* Long organiser names are cut to one line on the Post campaign card.
* Android image + text in one share is not available with current libraries.
* No independent users yet.

## 5. Verified consumer journeys
| Journey | Automated | Physical device | Independent user |
|---|---|---|---|
| 1.4.7 in-place upgrade | n/a | Yes (owner phone) | No |
| Share sheet: style switch, Story format, Save to gallery of a real card (9-day streak, 1080x1920) | Types/lint | **Yes, 2026-12-11** | No |
| 84 sample cards exported from the phone, sizes and QR codes checked | PNG checker | Yes | No |
| Invalid campaign link shows a friendly state | Backend tests | Yes | No |
| Public campaign page, OG tags, guest API | Yes | Browser only | No |
| Faucet page success/receipt/duplicate | 12 browser journeys on mock | Owner's real settled invoice reopened (read-only) | No |
| Public campaign page for invalid, upcoming, open, completed and full campaigns (live content checked) | Fetched from this PC | Not yet | No |
| Profile: Invite a friend opens the share sheet with QR | Types/lint | **Yes** | No |
| Signed-out link → sign-in → return to campaign → join → evidence → claim | Backend tests | **Not done** | No |
| Expired session, account switching, HC revoke, offline, large font, keyboard | Partly | **Not done** | No |
| Sending the link message and the native share chooser | n/a | **Not done** (system chooser not inspected) | No |

## 6. Independent-user evidence
None. No tester feedback exists apart from the owner's. Nothing is counted for traction.

## 7. Fiber and payments
Genuine Fiber (testnet, nodes A and B, 0.11.0-rc2): channel funded on CKB testnet and a 1 CKB payment A to B (`FIBER_TESTNET_PAYMENT_PROOF.md`); wallet deposits through Fiber invoices paid by the faucet payer; faucet payments; withdrawals via Fiber payment. **Internal ledger only (not Fiber):** reward credits to a participant's wallet, campaign funding reservations, refunds on close. Mock Fiber is used only in isolated test instances. A reproducible direct-reward-payout demo and an independently operated third-party node test are **not done**; they need the owner's approval for any live payment.

## 8. Architecture and security
`ARCHITECTURE_FOR_THE_OWNER.md`. Phone app plus Node API (SQLite), Fiber nodes on this PC, Tailscale Funnel public URL, Walk Admin loopback only. Wallet balances are the sum of immutable ledger entries. Caps and sponsor allowances unchanged.

## 9. Infrastructure and risks
Public `/health` returned ok on 2026-12-11. The PC, the Funnel and both Fiber nodes are single points of failure (laptop sleep, reboot, power). Backups: snapshot on each safe restart (`BACKUP_READINESS.md`); restore not rehearsed in this session. Faucet capacity and channel liquidity were not re-measured in this session.

## 10. Release readiness
Not ready to publish 1.4.8. Candidate is functionally complete for sharing but the acquisition journey, faucet journey and consumer audit are not verified on a device.

## 11. Hackathon submission readiness
Documents exist (`SUBMISSION_PACKAGE_FINAL.md` and others, some written earlier and possibly stale). Video demo, AI-use disclosure and final README sweep are outstanding. First commit 2026-12-02 satisfies "new project".

## 12. Remaining tasks by priority
1. Owner approval of `TESTNET_TEST_BUDGET.md`, then run the budgeted journey (faucet x2, fund, join, remote review, claim, withdraw to Node A, cancel and refund).
1. Owner-assisted device run (`OWNER_CHECKLIST.md`) of the acquisition journey (sign out, open link, sign in, return, join) and expiry/offline checks.
2. (done) faucet fix deployed; real faucet payment waits for the budget approval.
3. Recruit independent testers (`TESTER_KIT.md`); do not simulate any.
4. Direct Fiber reward payout demo plan (needs approval).
5. Sponsor impact / campaign completion report; public challenge and community links (after freeze).
6. Sweep stale submission documents; record the video; refresh the docs ZIP.
7. Decide on publishing 1.4.8 only after 1-2 pass.

## Update: budget round 1 and second-pass results (2026-12-11, evening)
* **Approved 10 CKB testnet budget; 6.0 CKB counted so far.** Details, hashes and reconciliation: `BUDGET_ROUND_1_REPORT.md`.
* **Genuine Fiber settlements this round:** 2 faucet deposits (1.5 CKB each, Node A to Node B) and 1 withdrawal of 1.0 CKB (Node B to an invoice on Node A, shown Paid on Node A). Duplicate faucet request on one invoice paid once (idempotent).
* **Internal ledger only:** funding a test campaign from a wallet, cancel-before-start refund (full refund; second cancel refused; early close refused).
* **Open reconciliation item:** Node B holds 2.0 CKB more than the ledger accounts for; the same gap existed before this round. Not yet explained.
* **Pending (needs the owner to walk):** evidence submission on the new review screen, sponsor review, and a direct claim to an external invoice. Until then the new review screen has been verified only by automated tests, including a new remote-review scenario test (146 backend tests passing).
* **Ordinary-user policy (live):** wallet access "everyone", campaign creation and reward participation "wallet users". A freshly registered account was able to create, fund and cancel a campaign and use the faucet through the API with no roles granted by hand.
* **Ops:** `recovery-status.ps1` all green (API, Funnel, both Fiber nodes, Tailscale, tasks, 2 fnn processes, database integrity). Hourly backups exist; a restore rehearsal on a backup copy passed integrity check. The `WalkDemoTunnel` scheduled task is disabled and the laptop remains a single point of failure.
* **New fixes since build 58 (uncommitted to a build):** campaign detail "Reward pool" now says "Total rewards to win" and uses the same figure as the list and public page (it showed the funded budget, 1 CKB, against 0.9 CKB elsewhere).
* **Keyboard check:** on the Feedback screen the focused field and the Send button stay above the open keyboard.

## Update: direct payout, reconciliation and build 60 (2026-12-11, night)
[PERSONAL ACTIVITY DETAILS REMOVED]
* **2.0 CKB difference explained** (`RECONCILIATION_REPORT.md`): platform-owned liquidity from two early test payments (6 and 7 Dec) that predate the wallet ledger; not missing funds, no adjustment made. Channel 33.225 CKB held vs 31.225 CKB owed. Re-derivable with `tools/admin-e2e/reconcile-trace.mjs`.
* **Budget:** 6.3 of 10 CKB gross used, 3.7 left. Nothing else moved.
[PERSONAL ACTIVITY DETAILS REMOVED]
* **Backend changes NOT yet deployed** (need owner approval; snapshot first): `my_activity` totals, payment `phase`, `GET /v1/wallet/withdrawals/:id`, `visibility` column and endpoint, `impact` in the sponsor assessment. Backend suite 148/148 passing; fresh-clone `npm ci` + backend tests pass.
* **Invalid invoice:** a malformed invoice sent to the deployed API returns a clear 400 message and moves no funds (verified).
* **Milestone direct payouts:** assessed, deferred until after the hackathon (`MILESTONE_DIRECT_PAYOUT_ASSESSMENT.md`).
* **Not verified on a device:** the sponsor-facing review screen with real evidence (needs a second account on a second phone), signed-out/return flows, offline, large font, Health Connect revoke, account switching, session expiry (owner checklist items 5–11).
* **New documents:** `HACKATHON_GUIDANCE.md`, `FOUNDER_LEARNING_GUIDE.md`, `REPRODUCIBILITY.md`, `RECONCILIATION_REPORT.md`, `DIRECT_PAYOUT_EVIDENCE.md`, `MILESTONE_DIRECT_PAYOUT_ASSESSMENT.md`.


## Update: Wallet rewards, build 61/62 (11 Dec 2026)
- One authoritative reward status (`rewardStatus` / `rewardsOverview` in walk-service.mjs) feeds the Wallet, Rewards page and `GET /v1/rewards`. Claimable = approved activity + reached milestone + not yet claimed. Wallet claim works for fixed, cumulative and highest-only campaigns (the old "claim from the challenge page" refusal is gone server-side, so the published 1.4.7 app benefits too).
- Live data check (copy of the live DB): ladder 198 counted steps, 0 claimable, 0.05 claimed; fixed campaign paid over Fiber 0.1; lifetime 0.15 = 0.05 wallet + 0.10 Fiber. The earlier zero-steps result came from my offline script lacking the role policy, not from the data.
- Backend deployed 11 Dec 19:37; Round test campaigns set to development visibility; organizer view, plain transaction labels and payment states for deposits, funding and faucet added.
- Not yet verified: live claim of milestone 2 (needs 2 more real steps), the 1.4.7 app run against the new backend (no second device/emulator; covered by a field-contract test only).
- Budget unchanged: 6.3 of 10 CKB used.

## Update: live claim verified (11 Dec 2026, evening)
- Bug found by the owner on device: resubmitting activity was refused because the phone resends all records, including ones already reviewed (also in another campaign). Fixed server-side (own already-reviewed records are set aside; target counts earlier approved steps) and deployed twice with safe restarts; test count 151.
- Verified live: new evidence of [ACTIVITY TOTAL REDACTED] approved by the synthetic sponsor; Wallet showed 0.25 CKB ready; Claim credited milestones 2 and 3 to the Walk Wallet; balance +0.25 CKB; lifetime earned now 0.30 CKB wallet + 0.10 CKB Fiber.
- Still open: UX of the resubmit button (hard to find, label says review is complete); 1.4.7 app not run against new backend (contract test only); Wallet claim for fixed and highest-only models verified by tests, not live.
- Candidate: build 62 on the phone (versionCode 18, SHA-256 51dd3250...56d2), not published.

## Update: public alpha 1.4.8 published (11 Dec 2026)
- Public download re-downloaded after the safe restart: HTTP 200, 54,298,099 bytes, hash and signer match; page shows 1.4.8 alpha 7. Installed over the owner's existing install with data kept. Permissions equal 1.4.7 plus legacy WRITE_EXTERNAL_STORAGE (maxSdk 32, for saving share pictures on old Android).
- Also in this release: Submit activity button under progress, resubmission fix, Send feedback on Profile. Backend: Admin Adoption page (external vs founder vs synthetic, active-days distribution, Fiber payments by type, faucet separate), feedback states New / Under investigation / Planned / Resolved.
- Reconciliation re-run: channel 33.225, obligations 31.225, gap 2.0 CKB unchanged and explained. See LAUNCH_READINESS.md for liquidity, faucet budget (about 168.7 CKB left of 200) and capacity limits; TESTER_GUIDE.md for onboarding.
- Still unverified: real 1.4.7 app against new backend (contract test only), any independent user, offline/large-font/permission-recovery/account-switching checks.

## 1.4.9 release candidate (12 Dec 2026) — NOT published

- `artifacts/Walk-1.4.9-arm64.apk`, 54,309,115 bytes, SHA-256 `7b005fd15372f4f6aa647c8b421c6cf64feb2ca8d2ab9729d27452a05fca3b6e`, versionCode 19, same signer as 1.4.8 (`fac61745…3b9c`), permissions identical to 1.4.8. Public download is still 1.4.8.
- Fixes (from tester feedback): registration now writes the local profile and setup step before the app is told the account changed (the sign-in-again race); new flow Create account → Daily goal → Health Connect → Home, resumable; goal saved on the account (`PUT /v1/me/goal`, `dailyStepGoal` on `/v1/me`) and on the phone; existing users get no setup and no goal overwrite; wording shortened across consumer screens.
- Backend (additive, deployed 12 Dec 23:13 local): `users.daily_step_goal`, `PUT /v1/me/goal`, `feedback.source` + nullable `user_id`. 153 backend tests pass; app unit tests pass; lint 0 errors.
- Feedback: three items recorded as New with no reporter (`fdb_ext_148_signin|goal|text`). Resolve only after device verification: `node --no-warnings backend/src/record-external-feedback.mjs --resolve <id> "note"`.
[PERSONAL ACTIVITY DETAILS REMOVED]

[PERSONAL ACTIVITY DETAILS REMOVED]

## 1.4.9 alpha 8 — PUBLISHED 13 Dec 2026 (owner's conditional approval met)

- Public APK: `artifacts/Walk-1.4.9-arm64.apk`, 54,306,091 bytes, SHA-256 `e4d00fca75c55b7c811c599c51c79ece2b86e1793d6fa7bb1338a046e7dff68e`, versionCode 19, signer `fac61745…3b9c` (unchanged), permissions identical to 1.4.8. Landing page updated; the 1.4.8 file is kept for rollback.
- Fresh-account journey passed on a second phone (account "[ACCOUNT OR DEVICE IDENTIFIER REDACTED]", classified internal_tester): registered, signed in automatically, picked a non-default goal (3,000), Health Connect connected, Home showed the goal, Profile did not ask to sign in, force-close/reopen stayed signed in, Settings goal change found a real bug (not synced to the account) that was fixed in the final build and re-verified (server 8,000, Home 8,000).
- Caveat: Profile's "Signed in as" text was not seen directly; evidence is the account wallet and handle rendering plus the server session.
- Feedback: "Redundant sign-in" and "Missing personalized goal" resolved with evidence; "Excessive text" stays investigating.
- Public download: landing page confirmed from an external fetcher (shows 1.4.9, correct size and hash); the fetcher's 10 MiB cap prevents a full external APK fetch, so the full external download still needs a phone on mobile data.

**Drive mirror (13 Dec):** https://drive.google.com/file/d/11whZPyFaq7ydLCfi5oWeMOFvjrpbysNC/view?usp=sharing — downloaded through Google's confirm step: 54,306,091 bytes, SHA-256 identical to the published APK. Linked from the landing page ("Download slow or failing?"). The full outside download from the laptop host is still unproven (home upload ≈100 KB/s).

## Reliability and analytics batch (13 Dec 2026) — 1.4.10 is a CANDIDATE, NOT published
Public release is still **1.4.9 alpha 8 (versionCode 19)**. Nothing below changes what users download.

**Infrastructure (verified on the laptop)**
- Windows: automatic sleep and hibernate on AC set to *never* (`powercfg`); display-off (10 min), battery sleep (20 min) and critical-battery hibernate (2%) untouched. **Lid-close still sleeps the laptop** (owner decision pending).
- Crash recovery already in place: scheduled task `WalkDemoApi` (per minute, starts the API only if `/health` fails), `WalkFiberRecoverySupervisor`, Tailscale Windows service. `backend/start-demo-service.mjs` now refuses to start a second API when port 8787 is bound (no duplicate processes or EADDRINUSE loops).
- New independent monitor `backend/monitor/availability-monitor.mjs` (task `WalkAvailabilityMonitor`, own DB `backend/runtime/availability.sqlite`): every 30 s probes internet, Tailscale, local API, public URL and both Fiber nodes; records outages by cause (internet_disconnected, tailscale_failure, api_failure, public_path_failure, fiber_node_failure = degraded) and attributes gaps from the Windows event log (laptop_sleep, shutdown/reboot, monitor not running). Report: `node backend/monitor/availability-report.mjs [hours]`. **Limit: it runs on the same laptop, so it cannot prove true outside reachability.** That needs a third-party probe (owner account).

**Analytics (server live; client in 1.4.10 candidate)**
- Events carry `event_id` (idempotent, retries never double count), app version and build, and the time the person acted (accepted only if plausible). Allow-listed names/keys only; no health data, tokens, passwords or free text.
- Client (1.4.10): persistent on-phone queue (cap 300, 8 attempts), flush on launch/background/foreground with back-off, deleted only after server confirmation. New events: first_launch, app_open kind first/return, registration_started, goal_set/goal_changed, health_connect_permission, onboarding_started/completed, sync_failed (reason codes), app_error (code + screen only).
- Server-side: payment_outcome (kind + status only) for withdrawals, reward claims, milestone and wallet claims.
- Drive link: landing page now uses `/go/drive`, which logs a *click* (`mirror_clicks`) and redirects. Clicks are never reported as downloads.

**Sync diagnostics:** `sync_diagnostics` stores outcome + reason code (sharing_off, device_linked_to_other_account, identical_totals_guard, accepted_nothing_new, …) for shared-step and review-evidence submissions, never step counts or dates. Anti-fraud rules are unchanged.

**Classification:** new cohort `assisted_tester` (reported as its own group, not independent adoption). No existing classification was changed; [ACCOUNT IDENTIFIER REDACTED] is still unclassified pending the owner's confirmation (evidence: same install as [ACCOUNT IDENTIFIER REDACTED], 30 rows moved on 9 Dec, review evidence bound to the founder device).

**Payments:** `GET /admin/api/v2/payment-reconciliation` classifies every payment as reconciled / pending / uncertain / failed (deposits unpaid after expiry = closed) and lists only those needing attention, without invoices or hashes.

## 1.4.10 alpha 9 — PUBLISHED 13 Dec 2026 (owner approval: checks passed)
- APK `artifacts/Walk-1.4.10-arm64.apk`, 54,314,783 bytes, SHA-256 `520ea5b696fa977751d7fa9397f9fbf1228738f17c6931b4839fbf97322ffc7d`, versionCode 20, same signer (`fac61745…3b9c`) and permissions as 1.4.8/1.4.9. The public URL served exactly this file (size and hash verified over the public Funnel URL). Older 1.4.9 APK stays in `artifacts/`.
- Verified on the second phone (Redmi, account [ACCOUNT OR DEVICE IDENTIFIER REDACTED]) after installing over 1.4.9: events reached the live server with version 1.4.10 / build 20; with Wi-Fi off, events queued and arrived after reconnection with their original timestamps; two force-stop restarts produced no duplicate event ids; signed-in account, goal 8,000 and challenge lists intact; launch time 0.8–1.4 s. **Not tested on the owner's primary phone (not connected).** 1.4.9 clients: automated backend test (no event id, version or build) passes.
- Drive mirror: **owner must upload** `artifacts/drive-mirror/Walk-1.4.10-arm64.apk` (checksum file beside it). Until then the landing page states that Drive carries 1.4.9 with its own checksum; `/go/drive` redirect target is `WALK_DRIVE_MIRROR_URL`.
- Lid close on AC now does nothing (battery/DC behaviour unchanged: sleep). Walk Admin → Adoption now also shows service health (24 h), payment reconciliation, onboarding funnel, sync refusal reasons, downloads/Drive clicks and app versions.
- Note: upgraders from 1.4.9 emit one `first_launch` on first open of 1.4.10; it marks first launch of analytics, not a new install.

## Drive mirror updated to 1.4.10 (13 Dec 2026)
Drive file `1k-x2HJS522vStGqEQweLBab3dPfuA3X7` downloaded anonymously: 54,314,783 bytes, SHA-256 `520ea5b6…ffc7d` (matches the APK on the laptop). The landing page's "Get Walk for Android" now goes through `/go/drive` (click logged, not a download) to Drive; the laptop-hosted `/download/android` is the stated alternative.

## 1.4.11 UX declutter candidate (13 Dec 2026) — NOT published, awaiting owner's visual review
Public release remains 1.4.10. Candidate APK `artifacts/candidates/Walk-1.4.11-candidate-arm64.apk` (versionCode 21, same signer and permissions). First pass: shared header/state components stripped of eyebrows and intros; collapsible `Disclosure` for secondary explanations; Home, Activity, Challenges, campaign detail, Wallet, claims, deposit/withdraw, sponsor flow, Social/sharing, Friends, Profile, Settings, auth/onboarding and health-access copy rewritten; minimum text size raised on Profile. Financial, testnet, consent and sharing disclosures kept at decision points. **Not yet done:** before/after screenshots on a phone, large-font and small-screen checks (phone was disconnected). The excessive-text feedback stays open until the owner reviews the visuals.

## 1.4.11 UX candidate - second pass (13 Dec 2026, unpublished)
- Startup: Challenges, You, Feedback and Friends no longer show "Sign in" while a saved session is being restored (state is undefined until the account check ends; `hasSavedSession()` answers instantly offline). Verified on the Redmi: six captures after cold launch of Challenges and You show no sign-in prompt.
- Challenge detail: Progress and Details hidden for people who have not joined; description limited to 3 lines; "TOTAL REWARDS TO WIN" is "REWARDS". You tab: earned badges plus the three closest, "Show all" for the rest. Community detail: redundant "Open group" line removed.
- Review pack: ~/Downloads/Walk-UX-Review.zip. Website redesign preview (isolated, not deployed): website-preview/ (serve.cjs on 127.0.0.1:8899), screenshots in artifacts/website-preview/.
- Not yet visually reviewed: campaign creation steps 2-4, sponsor review, campaign management, share cards beyond the sample gallery, confirmation dialogs. 1.4.10 remains the public release.
