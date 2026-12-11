# Walk sharing inventory

Audit of every picture Walk could offer to share, what data it needs, whether that data exists today, and what it does for acquisition or retention. Each card needs a real reason to be shared, so this list is deliberately longer than what is built.

**Built in 1.4.8 candidate (not yet published):** eight achievement kinds in four styles (Bold, Minimal, Playful, On my photo) and two formats (Post 4:5, Story 9:16), plus the campaign invitation (QR) and a "Send link as a message" button that shares a text with a clickable link.

Privacy rules for every card: no wallet balance, no e-mail, no health history beyond the single figure the person chose to share. Any card that mentions CKB says "test network" and carries no real-world value claim. Only the campaign invitation carries a QR code.

| # | Card | Purpose | Generated where | Data needed | Data exists today? | Acquisition / retention | Status |
|---|------|---------|-----------------|-------------|--------------------|------------------------|--------|
| 1 | Today's steps / goal reached | Daily pride | Activity > Share this day | Day steps, goal | Yes (local SQLite) | Retention (daily habit) | **Built** |
| 2 | Personal best | Record moment | Activity > Share best day | Best day steps | Yes | Retention | **Built** |
| 3 | Goal streak | Consistency | Activity > Share streak | Consecutive goal days, last 7 days | Yes | Retention (streak protection) | **Built** (dots labelled "Last 7 days · filled = goal reached") |
| 4 | Weekly recap | Weekly ritual | Activity > Share week | 7 day totals, goal | Yes | Retention, weekly return | **Built** |
| 5 | Challenge completed | Finish line | Challenge detail | Joined challenge reached its end | Yes | Acquisition (friends see a campaign) | **Built** |
| 6 | Milestone reached | Progress inside a challenge | Challenge detail | Milestone steps | Yes | Acquisition + retention | **Built** |
| 7 | Reward earned (test network) | Proof of the sponsored walk | Challenge/wallet after claim | Reward amount, challenge title | Yes | Acquisition (the hook) | **Built** (disclosure on card) |
| 8 | Campaign invitation | Bring a friend into a campaign | Challenge detail | Title, organiser, pool, per person, places, dates, link | Yes (public API) | **Primary acquisition** | **Built** (QR + link message) |
| 9 | Monthly recap | Habit mirror | Activity | 30 daily totals | Yes | Retention | Next (after freeze) |
| 10 | Improvement vs last week | Motivation | Activity | Two weekly totals | Yes (already computed) | Retention | Next |
| 11 | First achievements (first goal, first week, first reward) | Onboarding delight | After the event | Event flags | Derivable | Acquisition from new users | Next |
| 12 | Personal invitation / goal declaration ("I am walking 10,000 a day, join me") | Peer pull | Profile | Goal, download link with opaque `src` | Yes | **Acquisition**, no health data beyond the goal | Next |
| 13 | Distance (estimated from steps, labelled estimate) | Alternative unit | Activity | Steps x stride | Estimate only | Retention | Later |
| 14 | Walking personality (morning / lunch / evening walker) | Identity, fun | Activity | 24 hourly buckets | Yes | Acquisition (shareable quiz-like result) | Later |
| 15 | Beat my steps (challenge a friend to today's number) | Direct invite | Activity | One day total, link | Yes | Acquisition | Later (needs link landing) |
| 16 | Walking partners / combined achievement | Social | Friends | Two friends' consent | Partially (friends exist) | Both | Later |
| 17 | Community milestone / collective total | Group pride | Community | Aggregate steps | Partially | Retention | Later |
| 18 | Leaderboard / competition result | Rank | Community | Opted-in ranks | Partially | Retention, but privacy-sensitive | Later |
| 19 | Sponsor impact report | Sponsor value | Walk Admin / sponsor view | Campaign stats (server) | Yes | Sponsor acquisition | Later (not a consumer card) |
| 20 | Achievement collection / badge shelf | Long-term | Profile | A badge system | **No** | Retention | Later (needs product design) |
| 21 | Before / after comparison, yearly journey, lifetime milestones (1M steps) | Story | Profile | Long history | Needs months of data | Retention | Later |
| 22 | Campaign completed thank-you (for sponsors/organisers) | Sponsor goodwill | Campaign page | Final stats | Yes | Sponsor acquisition | Later |
| 23 | First walk with Walk | Welcome | After first sync | First day | Yes | Acquisition | Later |

## Notes
* **Styles.** Bold (athletic editorial, one huge number), Minimal (cream, light weight, line drawings), Playful (colour, sticker number), On my photo (transparent PNG, white text with shadow). Elegant lifestyle was folded into Minimal rather than adding a fifth near-duplicate.
* **Glyphs differ per achievement:** progress ring (steps), peak with flag (best), flame (streak), bars (week), chequered flag (challenge), stepping stones (milestone), coin (reward).
* **Save** uses the Android gallery with no folder picking (Android 10+ needs no permission; Android 9 asks the ordinary storage question once). The earlier folder picker failed because Android refuses root folders such as Downloads and the owner chose a Google Drive provider; it was removed from the user flow.
* **Message with link.** The picture share (system image share) cannot carry text, so the campaign card has a separate "Send link as a message" button that shares text with the link.
* **Illustrative samples** in the review folder carry a red "ILLUSTRATIVE SAMPLE · NOT REAL DATA" label. The label is added only in the gallery, never on real cards.

## Feasibility audit of the extra cards (2026-12-11)
Priority is cards that give someone else a reason to install Walk, join a community, take part in a challenge or sponsor a campaign.

| Card | Accurate with existing data? | Finding | Decision |
|------|------------------------------|---------|----------|
| Personal Walk invitation | Yes. Needs only the public download page URL (+ opaque `src`). No health data. | Download page exists. Cheapest real acquisition card. | **Build next** (after freeze checks) |
| Community invitation | Partly. Invitations are single-use style tokens that expire or run out (`community_invitations`), and joining means pasting a code. There is no public community landing page. | Printing a live token in a public picture would expose it to everyone who sees it. A safe version needs a public landing page and a join-after-sign-in flow. | **Later**; do not put tokens in images |
[PERSONAL ACTIVITY DETAILS REMOVED]
| Community milestone / goal completed | Aggregate steps exist; community goals are not a first-class object (community challenges exist). | Needs a defined target to be accurate. | Later |
| Friend challenge invitation | Free challenges have `invite_code` and visibility; no public link. | Same token issue as community invitations. | Later |
| Leaderboard position | Rank exists (`my_rank`) but only for opted-in members. | Privacy sensitive; share only own rank, no names. | Later, low priority |
| Sponsor impact report | Yes: campaign stats on the server (joined, completed, paid). | Not a consumer card; belongs to the sponsor dashboard as an exportable picture or PDF. Strongest sponsor acquisition item. | Build after freeze if time allows |
| Campaign completion recap | Yes after a campaign closes (participants, steps, rewards paid in test CKB). | Needs the same "test network" disclosure. | Later |
| Monthly personal recap | Yes (30 daily totals, goal days, best day). | Retention; similar to weekly recap. | Next |
| Achievement collection | **Yes.** `achievements()` in `src/domain/insights.ts` already defines achievements with earned/progress and persisted unlock dates (`useAchievements`). | A single "Achievement unlocked" card and a collection grid are accurate today. | **Build next** with the Walk invitation card |

**Plan:** the next two cards are the Walk invitation and "Achievement unlocked"; both use existing data and add no privacy risk. Community and friend invitation images wait for a public landing page that never exposes a token. None of these are implemented in the 1.4.8 candidate.

## Sharing images with text on Android
Android's native share intent (`ACTION_SEND`) can carry an image and a text together (WhatsApp shows the text as a caption; some apps drop it). The libraries in the project cannot do both: `expo-sharing` sends the image only, and React Native's `Share.share` sends text/link only. Adding it needs a small native module or another dependency. Decision: keep two buttons (picture, and "Send link as a message") until that is worth a dependency.
