# Walk Alpha 2 release notes (draft; not published until the gates in ALPHA2_RELEASE_CHECKLIST.md pass)

**Why this release exists:** Alpha 1 could, on a phone where two Walk accounts signed in one after the other, briefly show the first account's data to the second after switching. The server never mixed accounts up; the app's screens could display a late reply meant for the previous account. Alpha 2 fixes this and everything below. If you installed Alpha 1, please update; Alpha 1 should not be shared further.

## Fixed
- **Account switching:** replies that started under a previous account are discarded; every screen opened above the tabs closes on sign-in, sign-out or session expiry; tabs reload empty.
- **Steps: no data vs zero:** days Health Connect has no record for show as "no data" and are not averaged as zero. A day whose records were deleted returns to "no data".
- **Sync:** one sync at a time; a refresh requested during a sync runs right after it; Home, Activity and Profile always show the same stored numbers.
- **Step access off:** Home says Walk cannot read steps instead of looking like an empty day.
- **Challenges:** list, filters, detail and progress agree; units and dates corrected.
- **Social:** Friends is at the top of Social with your friend count and a badge for waiting requests. Members can leave a community; owners and moderators can remove members (with confirmation; history and earned rewards are not erased).
- **Reward campaigns (testnet, approved accounts only):** clearer wording of the most a person can earn; FULL shown when every place is taken; personal review and claim deadlines (72-hour review window).
- **Errors:** connection problems are no longer reported as permission problems.

## Known limitations
- Alpha: expect rough edges. The service runs on the developer's computer and can be offline.
- Distance and calories are estimates from steps. Walk syncs only when opened.
- Community ownership cannot be transferred yet; an owner cannot leave while other members remain.
- Wallet and sponsored rewards are restricted to approved testnet accounts and use test money.
- Signed with a development key (alpha).
- Not yet verified: fresh installs and upgrades on other devices, real Health Connect permission revocation scenarios.
