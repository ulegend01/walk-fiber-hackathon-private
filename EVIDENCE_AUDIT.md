# Activity verification: what is actually checked (audit of 2026-12-11)

**Walk does not prove that anyone physically walked.** The testnet policy is a controlled human-review process on top of rule checks.

## Correction to earlier wording
Earlier text said the reviewer compares evidence with Health Connect "on the reviewer's own device". That was wrong. The code (`walk-service.mjs`, reviewedOnDevice; `app/review/[id].tsx`) asks the reviewer to confirm they compared the records with **the participant's** Health Connect history **on their device**. In practice the sponsor must look at the participant's phone (in person or by video). The server only requires the flag to be `true`; it cannot verify it. Both documents are corrected.

## What the sponsor receives (review screen)
Participant name and handle; challenge title, target, dates; join and submission times; automated policy result and the human decision state; every hard check with pass/fail and a reason; flags ("Check this" items must be acknowledged); total steps; per source app totals; per day records with recording method and counts; the interval list (start to end per record) when available; what was excluded and why; written limitations; the audit trail of review actions; a required reviewer note.

## Automated checks that run
Single step source, recording method labelled automatic or active, source metadata present, no midnight-spanning or overlapping entries, nothing before the join time or after the sprint window; anti-replay nonce; one device binding per account per challenge; no duplicate record hashes across accounts; near-duplicate interval detection across accounts (30% or more); implausible rate and payload validation; totals within range and above target. Hard failures block approval and cannot be overridden.

## What remains manipulable
* A person can shake the phone or use a treadmill; steps are steps.
* Health Connect data from a rooted or modified device, or from an app that writes data labelled as automatic, could pass the rules.
* The reviewer checkbox is an assertion. A careless or colluding reviewer (a sponsor reviewing their own friend) is the weakest point; the audit log records it but cannot prevent it.
* Device attestation (Play Integrity style) is designed but locked off.
* One person can run two accounts on two phones; duplicate detection only catches matching intervals.

## Is the sponsor decision meaningful?
The screen gives rules-based facts and flags rather than only an Approve button, and approval needs a note and acknowledgements. It is still a judgement on self-reported phone data. Possible improvements (not done): show hourly distribution next to the participant's usual pattern, show the participant's step rate histogram, and require a second reviewer above a reward threshold.
