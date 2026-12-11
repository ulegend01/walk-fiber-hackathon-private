# Activity verification: what is actually checked (audit and redesign, 2026-12-11)

**Walk does not prove that anyone physically walked, and nothing in the review screen claims it.** Review is three separate things: automated rule checks, risk indicators, and a human decision.

## What changed (candidate 1.4.8, backend deployed 2026-12-11)
* Removed the requirement that a reviewer confirm they compared records "on the participant's device". That was impractical for remote campaigns and was an attestation the server could not check. The backend no longer asks for it; the field is ignored if an old client sends it.
* The review screen is now: **1 Rule checks** (cannot be overridden), **2 Risk indicators** (patterns to look at, labelled "not proof"), **3 Human decision** (note required; reviewer must acknowledge any "check this" items). Plus an **evidence at a glance** block.

## What Walk can show a sponsor remotely
Submitted total versus target; participant and challenge facts; join and submission times; data source per origin; recording method per day; record counts; each record's start, end, steps and rate; hourly distribution of steps (UTC) with first record, last record, minutes of movement, longest quiet gap and the share held by the busiest hour; how this submission compares with others in the same challenge (median and highest, when 3 or more others exist); the participant's other submissions in Walk (approved, rejected, waiting); overlapping records; reused record identifiers; near-duplicates of other accounts; device or install shared with another account; earlier review actions and notes.

## Automated rule checks (hard, not overridable)
Meets target; everything started after joining; inside the sprint window and challenge dates; allowed sources and recording methods only (no Walk-generated or manual records); no reused records; not a copy of another account (30% rule); install bound to this account only; no existing claim. Plus at submission: anti-replay nonce, one install per account per challenge, payload plausibility.

## Risk indicators (soft)
High step rate in a record; very long record; overlapping records; identical step counts; round-number records; very fast accumulation after joining; multiple sources. Level shown: none found, notes only, or "N to look at". Ordinary walking can trigger some indicators and cheating can trigger none.

## What the system still cannot do
* It cannot tell walking from shaking the phone, a treadmill, a vehicle, or an app that writes data labelled automatic.
* A rooted or emulated device can produce believable records. Device attestation is designed but locked off.
* Reinstalling Walk creates a new install identity. Two accounts on two phones are only caught if intervals match.
* Duplicate checks compare only with evidence already in Walk.
* A reviewer can approve without looking. The audit log records who and why; a second reviewer above a reward threshold is not implemented.

## Is the review meaningful for a sponsor?
It now gives enough to decide remotely at small scale (a handful to dozens of submissions per campaign). For hundreds or thousands of participants it does not scale: every submission still needs a human. Practical next steps, not built: auto-approve low-risk submissions under a per-campaign policy chosen by the sponsor, a review queue sorted by risk, and a participant-side summary of why something was excluded.

## Verification status
Backend assessment fields covered by an automated test (145 passing). The new review screen compiles and lints; it has **not** been exercised on a device because no pending submission exists (needs the budgeted journey, step 4 in `TESTNET_TEST_BUDGET.md`).
