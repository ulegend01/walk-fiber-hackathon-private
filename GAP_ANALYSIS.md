# Walk product gap analysis (start of 1.4)

Written 2026-12-09 from a screen-by-screen audit of Walk 1.3.0 and public product documentation for comparable apps. It describes behaviour, not appearance; nothing here is copied from another product.

## What Walk 1.3.0 actually is

| Area | Today |
| --- | --- |
| Navigation | Today, Challenges, Community, You |
| Activity | Reads steps only. Home shows today and a 7-day bar chart. No history beyond 7 days, no day detail, no hourly pattern, no month view, no streak, no distance or energy context |
| Challenges | One hard-coded free challenge ("56K in seven days") stored on the device. Funded challenges exist only as sponsor-run testnet items. Users cannot choose among challenge types or create their own |
| Social | Communities, invitations, member list. The "Weekly movement" leaderboard reads the verified-activity ledger, which is fail-closed (no attestation verifier), so it is empty for real users. No friends list, no reactions, no way to see how you compare |
| Achievements | Three static achievements on the profile |
| Rewards | Works end to end for one restricted testnet challenge. Understandable only through developer-style wording |
| Verification | One tier only: human-reviewed single-source evidence. Ordinary activity and social features have no honest, privacy-respecting path |

## What comparable products do (from their own documentation)

- **Strava**: clubs with posts and events, time-limited challenges of different lengths, leaderboards, and kudos on activities ([support](https://support.strava.com/en-us/collections/19657598-clubs-challenges-and-community)).
- **Samsung Health**: a Together area with individual or team challenges ("get there first" or "go the farthest"), groups of up to 10, monthly global challenges, and a leaderboard with a "who can see my steps" choice ([support](https://www.samsung.com/us/support/answer/ANS10001382)).
- **Pacer**: walking groups with daily step comparison, several challenge types (leaderboard, daily goal, long-term target), an Explore area and an Insights section ([listing](https://apps.apple.com/us/app/id600446812?l=en-us)).
- **Apple Fitness**: rings that make daily progress legible, sharing with friends, 7-day head-to-head competitions, and an awards case for milestones ([Apple](https://www.apple.com/watch/close-your-rings/.)).
- **Sweatcoin**: shows that a phone's raw steps and "verified" steps differ, and converts only verified movement ([help](https://help.sweatco.in/hc/en-us/articles/360012752551-How-does-Sweatcoin-s-step-counting-algorithm-work)). Walk already explains this difference.
- **StepUp**: free social challenges with friends ([listing](https://apps.apple.com/us/app/-/id979101825)). Moonwalk is a crypto move-to-earn app; no reliable feature list was found, so it is not used as a reference.

## Gaps, ranked by effect on a first-time user

1. **No reason to open the app twice.** No streak, no history, no month view. Fix: Activity area with week and month views, day detail, hourly pattern, streaks and records.
2. **Social is empty.** Fix: an explicit, opt-in way to share daily step totals for social use only, kept strictly separate from reward-eligible evidence, with community leaderboards, and a clear privacy setting.
3. **Challenges are not a product yet.** Fix: a set of free challenge types with progress computed from the user's own history (daily goal, streak, weekly total, single big day), visible progress on the card, and completed states.
4. **Navigation mixes concepts.** Fix: Home, Activity, Challenges, Social, You.
5. **Rewards read as infrastructure.** Fix: lead with the user-visible outcome, keep verification wording short, and keep detail one tap away.
6. **Achievements do not reflect real progress.** Fix: derive a fuller set from stored history, with progress toward the next one.

## Constraints that shape the design

- Only read-only step access is granted today. Distance and calories shown in 1.4 are **estimates derived from steps** and are labelled as such; real distance and energy need extra Health Connect permissions and are listed as future work.
- Social step sharing is self-reported from Health Connect daily totals. It is **never** used for sponsor rewards, which keep the stricter evidence policy. The app and docs say so.
- No fabricated people, steps or rankings: empty states are real empty states.
- Forest-green, cream and lime stay. Contrast is already high; touch targets are at least 42 px.

## Implementation order

1. Branch `feature/walk-1.4-product` (done).
2. Domain logic with tests: streaks, period summaries, records, achievements, challenge progress, estimates.
3. Backend: opt-in social step sharing, community leaderboard on shared totals, tests.
4. Mobile: five-tab navigation, Activity, redesigned Home, free challenge set, Social leaderboard and sharing control, expanded achievements.
5. Build 1.4.0, install, verify on device, update docs.
