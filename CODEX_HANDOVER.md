# Codex handover (written 2026-12-14)

Read `AGENTS.md` first (rules and restrictions), then this file. `WALK_CURRENT_STATE.md` is the running log; if it disagrees with this file on a dated fact, the newer entry wins. No credentials are in this file; never add any.

Legend: **Implemented** = in code. **Verified** = checked by tests or on a device/isolated environment (how is stated). **Experimental** = works but unproven or testnet-only. **Planned** = not built.

## 1. Status in one paragraph
Walk is a working Android alpha with a live Node API on the owner's PC, testnet Fiber payments, and a finished (undeployed) marketing website. Days to deadline: 18 Dec 2026 23:59 UTC (freeze 15 Dec). The repository branch is `feature/walk-1.4-product`; the integration branch is `master`. No git remote is configured: nothing has been pushed anywhere, so the local repository and the Downloads backups are the only copies (an offsite copy needs the owner's authorisation).

## 2. Versions
| Item | State |
|---|---|
| **Public release** | **1.4.10 alpha 9**, versionCode 20, `artifacts/Walk-1.4.10-arm64.apk`, 54,314,783 bytes, SHA-256 `520ea5b696fa977751d7fa9397f9fbf1228738f17c6931b4839fbf97322ffc7d`, signer cert `fac61745…3b9c` (same key must sign every update). Served at `/go/drive` (Google Drive mirror, primary) and `/download/android` (laptop, alternative). **Verified** (public download hash checked). Tag `release-1.4.8` and `checkpoint-release-1.4.*` mark earlier releases. |
| **Candidate 1.4.11** (versionCode 21) | UX declutter and large-font fixes, no sign-in flash while restoring a session. **Unpublished; owner has not approved.** Built APK `artifacts/candidates/Walk-1.4.11-candidate-arm64.apk` (sha256 `844e1bee78090da19884dcdbe1f595dffb0dfdf651a4fe7049bae4424cb0a9de`) contains commits up to `b0caabb` only. Same permissions and signer as 1.4.10. |
| **App edits for 1.4.11 (now committed)** | Committed by mistake inside commit `5c5439c` (message says "Handover"; no history rewrite). `src/api/client.ts` (coalesces duplicate GET reads), `app/(tabs)/challenges.tsx` (parallel fetch at start), `app/challenges/[id].tsx` (full details and review rules visible before joining, expandable description), `src/components/ui.tsx` (`Disclosure defaultOpen`). `npm test` 159/159 and `tsc` clean with them. **Not built, not tested on a device.** Codex owns the final 1.4.11 build; review these before building. |

## 3. Website
- **Approved design (frozen).** Checkpoint tag `website-approved-2026-12-14` (commit `0a99794`); verified integration tag `website-verified-2026-12-14` (commit `4106736`). Pages: `/`, `/organize`, `/sponsors`, `/install`, `/space`. Design study folders `website-lab/a|b|c` are history only.
- **Status: NOT deployed.** The API serves it only when `WALK_SITE=on` (`backend/src/site-static.mjs`). Production steps, rollback and the exact config location: `website-lab/DEPLOYMENT.md`. Rollback A (instant) restores the legacy page `backend/public/index.html`, untouched.
- **Verified (isolated, synthetic):** `node --no-warnings backend/test-env/site-verify.mjs` -> 71/71: new/amended/cancelled/closed/expired/completed challenge handling, private challenges never listed, public links and QR, web registration and sign-in (API and real browser), `/go/drive` redirect, direct download with ranges, analytics counting, admin hidden from public traffic. Outage behaviour verified in a browser with stubbed fetch. Details: `website-lab/VERIFICATION.md`.
- **Not verified:** physical Android phone (none was connected), the real public URL, throttled network, screen reader.
- **Known website gaps:** photos are Unsplash placeholders (`website-lab/photos/CREDITS.md`, `ASSET-PLAN.md`: replace with commissioned or released imagery before launch); phone screens come from a test account (replace with fixture-account captures); the live challenge cards show only open and upcoming challenges and refresh every 60 s.
- **`/space` (existing web app) audit:** `website-lab/SPACE-AUDIT.md`. Read-only; rebuilding (Walk Web) has **not started** and needs owner direction. Keep it separate from the landing page.

## 4. Implemented functionality
**Verified on device and/or tests:** Health Connect step reading and local history; Activity day/week/hour; goals, streaks, achievements; communities with shared daily steps; friends; free challenges; sponsored campaigns (create, fund, join, fixed or milestone rewards, evidence submission, human review, claims, cancel/amend before start, visibility public/unlisted/development); custodial testnet wallet (deposit by Fiber invoice, withdraw, ledger); faucet; public campaign page `/c/<id>` with Open Graph and QR; guest browsing; share cards; analytics (funnels, downloads, mirror clicks, sync diagnostics) and Walk Admin (loopback only); availability monitor.
**Experimental:** human-review activity verification (not proof of walking), reward payouts over Fiber, remote evidence assessment, faucet capacity. **Planned / not built:** deferred deep links, device attestation (verifier disabled, shared sync gated), production (mainnet) rewards, offsite backup, hosting off the laptop, Walk Web rebuild, independent third-party Fiber node test.

## 5. Fiber payment architecture
- Two `fnn` 0.11.0-rc2 nodes on CKB **testnet**: A (RPC 8227, faucet payer) and B (RPC 8237, Walk's wallet node). Identities and data folders must never change; never start a duplicate identity.
- **Genuine Fiber:** wallet deposits (user pays a Fiber invoice, API credits it), faucet payments, withdrawals (Fiber payment to the user's invoice), a funded channel with a 1 CKB A to B proof (`FIBER_TESTNET_PAYMENT_PROOF.md`), a verified live claim (`DIRECT_PAYOUT_EVIDENCE.md`).
- **Internal ledger only, not Fiber:** reward credits to a participant wallet, campaign funding reservations, refunds on close. Always label this honestly.
- Wallet balances are sums of immutable ledger entries (`wallet.mjs`); pending payments are reconciled by lookup, never blindly retried; queue persists across restarts. Details: `FIBER_INTEGRATION.md`, `WALLET_ARCHITECTURE.md`, `RECONCILIATION_REPORT.md`, `FAUCET_OPERATIONS.md`.
- Testnet budget: 10 CKB gross approved, about 6.3 used, about 3.7 left (`TESTNET_TEST_BUDGET.md`, `BUDGET_ROUND_1_REPORT.md`). No payments since. Sponsor allowances and caps unchanged; do not change.
- Rewards carry no real-world monetary value; say so wherever rewards appear.

## 6. Database, services, operations
- Live DB `backend/data/walk.sqlite` (SQLite, git-ignored). Hourly consistent copies in `backend/runtime/backups/`, plus a snapshot before every safe restart (`BACKUP_READINESS.md`). Restore rehearsed on a copy once (11 Dec). Offsite backup: planned, needs approval.
- Start/recover: scheduled tasks `WalkDemoApi` (re-runs the API every minute), `WalkFiberRecoverySupervisor`; start sequence in `backend/start-demo-service.mjs` (its environment is a whitelist: new env vars must be added there). Safe API restart: `powershell -NoProfile -File backend/restart-api.ps1`. Status: `backend/recovery-status.ps1`. Health: `GET /health`, public `https://[HOSTNAME REDACTED]/health`.
- Port 8788 is the loopback admin listener (do not bind or kill). Tasks start at Windows sign-in, not boot (`AVAILABILITY.md`). The laptop, Funnel and both nodes are single points of failure; no hosting bought; external uptime monitor needs a third-party account (owner).
- Operator docs: `OPERATOR_GUIDE.md`, `OWNER_ADMIN_GUIDE.md`, `OPERATIONS_CHECKLIST.md`, `ANALYTICS_METRICS.md`.

## 7. Test and build commands
```bash
npm test && npx tsc --noEmit && npx expo lint
node --no-warnings backend/test-env/site-verify.mjs          # website integration (isolated)
node --no-warnings backend/test-env/serve-fixtures.mjs 8799  # fixture API (mock Fiber, synthetic accounts @fixtures.invalid; see backend/test-env/README.md for the throwaway password)
bash backend/test-env/build-fixture-apk.sh                   # "Walk FIXTURE" APK (separate package com.walklab.healthconnect.fixture, points at 127.0.0.1:8788; use adb reverse)
node website-lab/site/build.cjs && node website-lab/site/publish-local.cjs   # rebuild site pages, copy to backend/public/site
node website-lab/site/preview-server.cjs                      # preview at http://127.0.0.1:8900 (stubs downloads, proxies only the public challenge list)
```
- Release Android build: Gradle `assembleRelease` on the generated `android/` (needs the Android SDK and the owner's release keystore, which is not in the repo; `app.json` and `android/app/build.gradle` must carry the same version and a higher versionCode). Takes 8-10 minutes; log should end `EXIT 0`. Run from a bash script; do not edit sources meanwhile. Steps and rationale: `REPRODUCIBILITY.md`, `RELEASE_1.4.7.md` style notes.
- Devices: owner phone 13T (protected, see AGENTS.md); Redmi test phone (serial in `adb devices`, test account only). Screenshot only with Walk foreground. At last check **no phone was connected**.

## 8. Outstanding tasks (priority order)
1. Owner decisions: approve (or defer) website deployment; approve/hold 1.4.11; photography source.
2. Phone test of the isolated website build over `adb reverse` (needs a connected phone), then deploy per `website-lab/DEPLOYMENT.md` if approved.
3. Rebuild final 1.4.11 candidate with the uncommitted edits; install on the Redmi; re-measure Challenges load time; repeat accessibility checks (1.5x font, small display) on that build; restore phone settings afterwards (font scale, display size).
4. Fixture-based visual review (not done): campaign creation steps, sponsor management and review, confirmation dialogs, error states. Updated screenshot archives.
5. Hackathon deliverables: demo video (owner), AI-use disclosure, README sweep, stale submission docs, submission via CKBoost by 17 Dec target (`SUBMISSION_PACKAGE_FINAL.md`, `SUBMISSION_CHECKLIST.md`, `HACKATHON_REQUIREMENTS_AND_STRATEGY.md`). First commit 2026-12-02 predates the hackathon period start (4 Dec): the owner must confirm the "new project" rule with organisers; do not alter history.
6. Independent testers: none exist. Recruit (`TESTER_KIT.md`); never simulate.
7. Carry-over: delete leftover `walk-fresh-*` folder in Temp; the "excessive text" feedback stays open until the owner confirms 1.4.11.

## 9. Known bugs and limitations
- Challenges screen on a phone feels slow (about 7 s cold): measured as the phone-to-Funnel network path (cold connection, 20-30% packet loss), not server or database. Mitigations are in the uncommitted edits; no fix for the network itself (hosting move is a planned, unapproved option).
- No deferred deep links. Activity verification is human per submission and does not scale to hundreds. Storage permission for saving images on Android 9 and below untested. Long organiser names truncated on one share card. Image-plus-text share not possible with current libraries.
- Website: placeholder photos; unlisted challenges are reachable by direct link (by design). `/space` gaps in `website-lab/SPACE-AUDIT.md`.
- No independent users; owner and fixture data must never be shown as traction.

## 10. Hackathon requirements (summary)
Submit through CKBoost by Fri 18 Dec 2026 23:59 UTC (no extensions). Needs a new user-facing product, public interface, a video showing Fiber features working, technical Fiber breakdown, audience, market research, product-market fit, roadmap, team details. Judged on completeness, flow, Fiber/CKB relevance, technical soundness, usability, viability, documentation, usefulness. AI use allowed but must be disclosed and the code understood. Lead with the consumer story, show Fiber as the rail, label internal ledger honestly.

## 11. Commits, tags, rollback
- Recent: `4106736` website integration (inactive), `2394bf1` live-challenge refresh, `0a99794` approved website, `b0caabb` 1.4.11 candidate (UX, no sign-in flash), `c9df3ee` Drive mirror primary, `76e437d` publish 1.4.10.
- Tags: `website-approved-2026-12-14`, `website-verified-2026-12-14`, `release-1.4.8`, `checkpoint-release-1.4.2` ... `1.4.7`, `verified-fiber-731e22a`.
- **Website rollback:** switch off `WALK_SITE` and run `backend/restart-api.ps1`; or `git checkout website-approved-2026-12-14 -- website-lab/site` then `node website-lab/site/publish-local.cjs`; offline copy `~/Downloads/Walk-Website-Approved-Backup.zip` (SHA-256 manifest inside).
- **App rollback:** Android refuses lower versionCodes; roll forward with a higher versionCode, same signing key, repoint `androidApkPath` and the landing page, restart, re-verify the download hash (`ROLLBACK.md`).
- **Backend rollback:** `git checkout <checkpoint> -- backend/src backend/public`, then `backend/restart-api.ps1` (snapshot is taken first).

## 12. Documentation map
`WALK_CURRENT_STATE.md` (authoritative log) · `ARCHITECTURE.md`, `ARCHITECTURE_FOR_THE_OWNER.md` · `FEATURE_INVENTORY.md` · `FIBER_INTEGRATION.md`, `WALLET_ARCHITECTURE.md` · `EVIDENCE_POLICY.md`, `ATTESTATION_POLICY.md` · `OPERATOR_GUIDE.md`, `AVAILABILITY.md`, `BACKUP_READINESS.md`, `ROLLBACK.md` · `TESTING_METHODS.md`, `backend/test-env/README.md` · `HACKATHON_REQUIREMENTS_AND_STRATEGY.md`, `SUBMISSION_PACKAGE_FINAL.md` · `LIMITATIONS_AND_ROADMAP.md` · `website-lab/` (`README.md`, `DEPLOYMENT.md`, `VERIFICATION.md`, `SPACE-AUDIT.md`, `INTEGRATION-AUDIT.md`, `ASSET-PLAN.md`).

## 13. Working rules for the next agent
Make small reversible changes; commit often; tag before risky work; run the tests above; state what you could not verify; ask the owner before anything in the restricted list in `AGENTS.md`; keep the website design untouched. Claude Code and Codex share this working tree: check `git status` before editing and do not overwrite uncommitted work.
