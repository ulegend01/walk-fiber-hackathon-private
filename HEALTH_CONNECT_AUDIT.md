# Fitness and Health Connect audit (2026-12-10)

[PERSONAL ACTIVITY DETAILS REMOVED]

## How a step number is produced
- Daily totals come from Health Connect's own aggregation (`aggregateRecord`, `COUNT_TOTAL`), which de-duplicates overlapping sources by the user's source-priority list. Walk never sums raw records itself.
- The React Native wrapper (`react-native-health-connect` 4.1.3, `ReactStepsRecord.parseAggregationResult`) converts a null native aggregate into `0.0`. The Android docs say the native aggregate is null when no record contributed. So **a returned 0 alone cannot tell "walked nothing" from "no data"**.
- The wrapper also returns `dataOrigins` (apps whose records contributed). Empty = no record contributed. Non-empty with 0 = records exist and total zero. Walk now stores a day only when `dataOrigins` is non-empty (`classifyDays`, Auto).
- A day Walk had stored that now reports no contributing records (record deleted, source removed) is cleared back to "no data", not left stale and not turned into 0 (Auto).

## What can and cannot be distinguished
| Situation | Shown as | Reliable? |
|---|---|---|
| Records exist, steps > 0 | steps | yes |
| Records exist, total 0 | recorded 0 | yes (dataOrigins non-empty) |
| No record for the day (phone off, tracker unused, source stopped) | "no data" | yes that nothing was recorded; **cannot** say why (off, failed recording, or truly idle) |
| Records deleted in Health Connect (inside 30-day window) | goes back to "no data" | yes, re-read on every sync |
| Older than 30 days without history permission | not read; kept as last stored | Walk cannot re-check it; corrections there are noticed only through the change log with the history permission |
| Permission denied or revoked | "Step access is off", today shown as unknown, saved history kept | yes |
| Sync failed (exception) | error line, saved data untouched | yes: the whole read happens before any write, so a failure writes nothing (Code) |
Uncertainty is communicated, never filled in: Walk does not count a missing day as inactivity.

## Intended calculations
- **Goal per day:** each stored day keeps the goal in force when it was captured; changing today's goal only affects today onward (Auto).
- **Averages (week/month/year):** over stored days only. A month with no stored day is `null`, shown as no data (Auto).
- **Streak:** consecutive local days meeting that day's goal; a day with no data does not meet the goal, so it ends a streak. Today does not break a streak until the day is over (Auto). This is a deliberate, published rule: missing data cannot extend a streak.
- **Records:** best day/week/month use only fully stored periods; coverage dates are shown; zero-before-first-activity history is not presented as lifetime (Auto).
- **Achievements and dates:** dated from stored history only; undated when history is missing (Auto).
- **Distance and energy:** estimates from steps (0.75 m per step, 0.04 kcal per step), always labelled "estimated". Not measured.
- **Personal challenge progress:** computed from the same stored totals as Home and Activity (Auto, shared `insights.ts` functions).

## Sync behaviour
- One sync at a time across all screens (`createSyncGate`, Auto). Automatic triggers (screen focus, returning to the foreground) are rate-limited to once a minute. A manual refresh during a sync is queued once, keeps a permission request, and runs after the current sync; it cannot queue itself again, so there is no loop (Auto). A throwing sync releases the gate (Auto).
- After every sync all mounted activity screens reload from storage (Code).
- Change token: first run stores a token; expired token triggers a fresh token and relies on the 30-day re-read; deletions are dated through a local record-id map (Code; **Open** on device).
- Background: Walk syncs only when opened or brought to the foreground. There is no background sync (documented limitation).
- Account switching: activity is stored per phone profile, not per Walk account; social sharing is bound to one account per install (Auto, existing ownership tests).

## Not verified
- Behaviour with real revoked permissions, expired tokens and edited records needs the phone's genuine Health Connect data and was **not** exercised (the owner forbade synthetic records on the real phone). An emulator would allow this safely; see TESTING_METHODS.md.
- Hourly chart data uses `aggregateGroupByDuration`; empty hours show 0 for that day only when the day itself has data.
