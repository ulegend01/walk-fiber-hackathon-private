# Walk — consolidated phase report (2026-12-11)

Legend: **IMPL** implemented · **AUTO** automated-tested · **MOCK** tested against a mock Fiber node · **DEVICE** verified on a physical phone (the owner's Xiaomi 13T) · **INDEP** verified by an independent user. **No item below is INDEP: no independent tester has used Walk yet.**

## 1. Published release
- **Walk 1.4.3 (alpha 3), versionCode 13.** Public URL: https://[HOSTNAME REDACTED]/download/android (page: https://[HOSTNAME REDACTED]).
- Size 53,949,963 bytes. SHA-256 `086051b679a77080afa106acdc41d6be0dc7237900074a4d4dcc0944e08878c2`. Package `com.walklab.healthconnect`.
- Signing certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` — the Android **debug** certificate, same as Alpha 2. Upgrades install over Alpha 2, but it is not a store-grade key (limitation).
- The public file was downloaded back and its checksum, `apksigner` and `aapt2` output matched. The phone's installed APK was built from the same file.
- **1.4.2 was published first and had a crash** on the Sponsor screen for accounts with no sponsor limit (null to BigInt). Found by a device route sweep, fixed, republished as 1.4.3 the same day. 1.4.2 is marked superseded in `RELEASE_1.4.2.md`. Rollback strategy (a lower versionCode cannot install over a higher one; ship a higher number) is in `RELEASE_1.4.3.md`.
- Git: commits up to "Publish Walk 1.4.3 …", tags `release-1.4.0-alpha2`, `checkpoint-release-1.4.2`, `checkpoint-release-1.4.3`. **A 54 MB 1.4.2 APK was committed by mistake (commit 3c231b3) and untracked in the next commit; the blob stays in history because history was not rewritten.**

## 2. Deployment and default permissions
- API redeployed with the safe restart script (snapshot taken first). Health OK; `recovery-status.ps1` all checks pass (API, public funnel, both Fiber nodes with 1 ready channel, Tailscale, tasks, DB integrity).
- Defaults: wallet open to everyone; campaign creation and reward participation open to registered wallet users; faucet open with ownership tickets **required**. Ordinary users get an uncapped sponsor grant; each campaign must be fully funded with testnet CKB. Per-user restrictions still override. Legacy participant/reviewer allow-lists no longer block ordinary users (AUTO, 8 tests).

## 3. Faucet
- Config unchanged: global 200 CKB, max 50 per request, 50 per day, no lifetime cap, 100 CKB reserve. Usage so far: **3 requests, 8 CKB, all settled, all by the owner's account**; 1 pasted-invoice request (before tickets) and 2 requests from inside the app.
- Ownership ticket (HMAC, 30 min, bound to invoice + account): AUTO and MOCK (11 browser journeys): valid ticket, reopened unpaid deposit gives a fresh ticket, foreign/expired/replayed/tampered tickets rejected, concurrent use credited once. Alpha 2 users and bare invoices get a clear "open the faucet from inside Walk / update Walk" message (checked against the live API).
- **Not yet verified on the device with enforcement on**: one real faucet request from Wallet, Deposit, Get testnet CKB. It needs the owner to tap it (or any tester). The earlier real run (credited in 11 s, once) was before enforcement.

## 4. Liquidity (read from the nodes just now)
- Node A (faucet payer): 388 CKB spendable on its channel. Node B (Walk backing): 388 CKB inbound (deposits) and 11 CKB outbound (withdrawals and Fiber-paid rewards are limited by this).
- Health checks now warn when faucet-usable liquidity is under twice the per-request max and when Node B inbound is under 20 CKB. Replenishment plan: `FAUCET_OPERATIONS.md`.

## 5. Financial reconciliation
- Ledger sums to **zero** across all accounts (checked after both campaigns were funded). Owner wallet 7.2 CKB; each campaign holds 0.4 CKB. No paid invoice is stuck; pending deposits are genuinely open or expired on the node.
- Genuine Fiber evidence: deposits and faucet payments (hashes in the DB), one reward claim with a stored Fiber hash. A second paid claim has no stored hash, so it is **not** counted as proof (`JUDGE_GUIDE.md`). Funding a campaign from the wallet is an **internal ledger entry, not a Fiber payment**, and the app says so.

## 6. Campaigns (created and funded from the app on the phone with the real owner account, 0.8 CKB from the existing wallet)
| Campaign | Config | Funding |
|---|---|---|
| Quick Walk [ACTIVITY TOTAL REDACTED] | [ACTIVITY TOTAL REDACTED], 0.1 CKB, 4 places, 11–14 Dec, claim by 17 Dec | 0.4 CKB confirmed, active |
| Step Ladder milestones | 100/200/[ACTIVITY TOTAL REDACTED] pay 0.02/0.03/0.05 cumulative, 4 places, same dates | 0.4 CKB confirmed, active |
- DEVICE: creation wizard, review summary, wallet funding, both appear under Challenges, Sponsored (OPEN, 0 taking part), detail shows places open ("4 of 4"), dates, goal, reward, a Share button. The public share pages exist (AUTO and a live fetch of an earlier campaign).
- **Participation, progress, evidence, review, claims and refund of unused funds are NOT yet exercised on these two campaigns**: they need real people on their own phones. The earlier campaigns from Alpha 2 remain untouched. Nothing was fabricated.

## 7. Campaign sharing and discovery (item 5)
- Verified: sponsored campaigns appear in the Challenges tab for any user; detail shows places left, dates, requirements before joining; **Share this campaign** sends the public page link; the page has an "Open in Walk" button and the download link; `walklab://challenges/<id>` opened the campaign on the device.
- Gaps: free challenges have invitation codes but sponsored campaigns do not (they use the link and Discover); the link was not tested through a real share sheet or a second phone; the public page is plain, not rich-preview tested. Not claimed as working beyond what is listed.

[PERSONAL ACTIVITY DETAILS REMOVED]
- Opened without crash: Sponsor, Sponsor dashboard, Wallet, Wallet info, Withdraw, Claims, Friends, Feedback, Settings, Community create/join, Free challenge create, Activity, Challenges, Community, Profile, campaign detail (about 20 screens).
- Findings (fixed): Sponsor and dashboard crash for no-limit accounts; a render failure closed the app (now a recoverable error screen).
- Findings (not fixed, small): "Reward pool fully claimed" can sit next to a "Join challenge" button on a finished campaign; milestone campaign cards show the first milestone's step count ("[ACTIVITY TOTAL REDACTED]") rather than the top one; a "Developer tools: quick test challenges" link is visible to sponsors; drafts of the owner's Sponsor screen keep stale placeholder text. Candidates for 1.4.4.
- **Not done**: light/dark and large-font passes, offline and permission-denial recovery, keyboard overlap, contrast measurement, full Friendly Race / Team Sprint / community milestone walkthroughs. Not claimed.

## 9. Reconciliation worker and restart (item 8)
- Unexpected API restart: **no evidence of a crash** (no OS or scheduler events; the process start times match my own safe restarts). The earlier "not answering" reading came from a 5-second probe during a heavy Android build. Heartbeat file, clean/unclean exit log and signal handlers were added.
- 20-second reconcilers: guarded against overlap, use the same idempotent ledger keys as the on-open path, stop after three consecutive failures (circuit breaker). AUTO.

## 10. Infrastructure (item 9)
- Daily backup (`VACUUM INTO`, 14 kept, checked every 6 h): today's file exists. **Restore test passed** in an isolated instance (integrity ok, 4 users, ledger sum 0, API started from it).
- Recovery after Windows restart: tasks start **at sign-in, not at boot**, so a reboot with nobody signed in leaves Walk down. Findings and a proposed S4U boot trigger are in `AVAILABILITY.md`; **nothing changed, no reboot done**. Hosting and liquidity plan: `AVAILABILITY.md`, `FAUCET_OPERATIONS.md`. The Fiber recovery executable lives outside the repo and should be backed up.

## 11. Analytics (item 10)
- Server-side events are deduplicated (15 min per user per name) and never count as activity; DAU and activity use only client `app_open` and `screen_view`. Reconciliation emits nothing. Downloads are counted as requests, not installs. Cohorts separate developer, synthetic and independent testers. AUTO (test "analytics dedupe / no inflation"). Coverage limitation: only users whose app can reach the API are visible.

## 12. Automated test totals
- Backend 128/128; admin browser journeys 24/24; faucet journeys 11/11 (MOCK); TypeScript clean. Not covered by automation: mobile UI (device sweep is manual).

## 13. Submission readiness
- Written: `JUDGE_GUIDE.md`, `TESTER_MESSAGE.md` (now 1.4.3), `CAMPAIGN_GUIDE.md`, `CAMPAIGN_TEST_PLAN.md`, release notes, `AVAILABILITY.md`, `FAUCET_OPERATIONS.md`, website. Honest framing kept: Health Connect data and sponsor approval are **not** cryptographic proof of movement; internal wallet entries are not Fiber settlement; no traction claimed.
- Not refreshed this turn: current screenshots of the consumer app (the Walk-only screenshot rule and the earlier floating-window incident led to accessibility-tree use only), README/architecture/business-model/competitive documents beyond what exists.

## 14. Remaining limitations and what needs a person
1. Real independent testers must join the campaigns (INDEP evidence is zero).
2. One owner tap-through of the faucet with ticket enforcement on.
3. Debug signing key; PC must be signed in; single node pair with 11 CKB outbound.
4. Clean Alpha 2 to 1.4.3 upgrade on a second device was not run (schema unchanged since Alpha 2; in-place upgrade 1.4.2 to 1.4.3 kept data).
5. Withdrawal to on-chain CKB is "coming soon".
