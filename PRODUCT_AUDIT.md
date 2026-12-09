# Walk product audit (1.4.0 working branch)

Date: 2026-12-09. Branch `feature/walk-1.4-product`. Status labels:
[PERSONAL ACTIVITY DETAILS REMOVED]

"Implemented" does not mean "device verified". Items below say which.

| Area | Feature | Status | Notes |
|---|---|---|---|
| Fitness | Today steps, goal ring, % and remaining | device (1.2/1.3 build); redesigned Home in 1.4.0 is **implemented, build-checked only until device-tested** | Reads Health Connect aggregate |
| Fitness | Distance / energy | partial | Labelled **estimates** from steps (0.75 m/step, 0.04 kcal/step), not sensor data |
| Fitness | Streak, goal-reached days | auto | `insights.ts`; unfinished today does not break a streak |
| Fitness | Activity screen: Day/Week/Month/Year, date navigation, calendar picker, tappable bars, hourly view | implemented (new in 1.4.0), domain logic auto-tested; UI **not yet device verified** | Hourly uses `aggregateGroupByDuration` |
| Fitness | Local history growth | implemented | Incremental sync (3 recent days + gaps in last 30); stored locally |
| Fitness | Older history | partial | Needs `ReadHealthDataHistory`; zero-step days before then are stored as "no data", never as zero |
| Fitness | Missing vs zero | auto | Dashed stub / "No data"; averages exclude unsynced days |
| Fitness | Per-day goal preserved | auto | `goal_steps` column; editing today's goal does not rewrite earlier days |
| Fitness | Personal records | auto | Shows its coverage window; week/month records need fully stored periods; no lifetime claims |
| Fitness | Achievements (15) with unlock dates and progress | auto (logic); persisted in `achievement_unlocks` | Not all financial |
| Fitness | Deletion / revoked-permission handling | partial | Last 30 days are fully re-read each sync, so Health Connect deletions there are reflected; older days stay as last read (cannot be re-checked without extended history) |
| Challenges | Free on-device: best-day, streak, 7-day total, 30-day total | auto (progress logic); UI not device verified | Progress counts only after joining |
| Challenges | Sponsored (testnet) with rules, pool, join | device (1.2/1.3) | Backend-verified lifecycle |
| Challenges | Community / team cumulative challenges, challenge creation templates | **missing / planned** | |
| Challenges | Discover/My/Upcoming/Active/Completed | partial | Active/Upcoming/Completed filters exist; richer discovery planned |
| Verification | Cross-account evidence reuse | auto (5 adversarial tests) | Global record identity, near-duplicate match, install binding, join-time rule |
| Verification | Limits | documented | Reinstall/data clear resets install binding; compromised client can fabricate Health Connect data; pre-1.4 hashes were account-scoped and not backfilled |
| Verification | Production attestation | **disabled, fail-closed** | No verifier configured |
| Verification | Human review of testnet evidence | restricted demo; device (reward paid on testnet) | Reviewer sees summaries, not raw records |
| Rewards | Testnet payout via Fiber, claim with invoice paste/QR | device (first payout verified); paste/QR UI not device-tested | Node A stands in for a participant wallet; this is **not** a participant wallet or spendable balance |
| Rewards | Wallet SDK/embedded wallet | **planned** (research pending) | No custodial wallet will be built |
| Social | Opt-in step sharing + community leaderboard (backend) | auto | Client UI for sharing toggle and leaderboard **not built yet** |
| Social | Friends, community detail tabs | partial / missing | |
| Profile | Records, achievements, settings, change password | implemented; settings/password not device-tested | |
| Web | Web client | partial | Needs desktop-browser test |
| Release | Public APK | 1.2.4 currently served; 1.4.0 only after validation | |
| Not claimed | Production reward verification, mainnet, any real funds | not done | |

## Known gaps to close before freeze (Dec 15)
1. Device-verify Home, Activity, Profile, Challenges on 1.4.0 (screen read via adb screencap).
2. Social tab: sharing toggle + community leaderboard UI; sync of daily totals to `PUT /v1/social/steps`.
3. Rewards dashboard states and honest wallet explanation.
4. Evidence review screen with hard constraints and audit trail.
5. Onboarding, settings depth, accessibility pass, web test.
6. Research documents: competitor benchmarks (remaining sources), Fiber wallet options.

## Test challenges (development only)
| Challenge | Status |
|---|---|
| Quick Start, Mini Walk, Power Walk (solo, on-device) | implemented, domain logic auto-tested, **not yet device-tested** |
| Friendly Race (multi-user), Team Sprint (team), Reward Sprint (sponsored, funded) | **not built**; need backend sub-day challenges; Reward Sprint needs your approval for funding |
| Admin-created short challenges with configurable targets/types | **not built** |

## Backend deployment 2026-12-09
Cross-account replay protections are live on the demo API (see DEVLOG). Pre-1.4 evidence hashes were account-scoped and cannot be backfilled.

## Update: social, review and test races (2026-12-09 evening)
| Feature | Status |
|---|---|
| Social overview with combined totals, contribution, rank, goal | implemented; **device-verified** (dev4 screenshot showed real totals, #1 rank, switch on); backend auto-tested |
| Per-account binding of phone history for sharing | implemented; domain logic auto-tested; not device-tested with a second account |
| Community weekly goal (owner/moderator) | backend auto-tested; goal editor UI not device-tested |
| Friends | **not built** |
| Evidence review screen (rules, flags, intervals, limits, audit) | backend auto-tested; screen implemented, **not device-tested** |
| Friendly Race, Team Sprint (dev-only, multi-user) | backend auto-tested; screens implemented, **not device-tested**; needs two accounts on two phones |
| Reward Sprint | **not built; needs funding approval** |
| Admin-created custom short challenges | partly: fixed presets only; configurable targets and durations exist in the API but not the UI |
