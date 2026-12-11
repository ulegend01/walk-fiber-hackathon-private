# Activity evidence rules (testnet human-review policy)

Human review is a **controlled testnet approval process**. It is not device attestation and not conclusive proof of physical movement.
Production verification (`WALK_ATTESTATION_VERIFY_URL`) stays locked; none of the rules below relax it.

## Individual entries that are excluded (the rest is still reviewed)
Excluded entries never count and are reported back to the person submitting.

| Reason | Where | Reported as |
|---|---|---|
| Second step source (only one source counts, phone sensor first) | app | "N entries from a second step source" |
| Manual or unknown recording method | app | "not labelled as automatic or actively recorded" |
| Missing source metadata | app | "missing source details" |
| Spans local midnight | app | "spanning midnight" |
| Overlaps another entry | app | "overlapping another entry" |
| Started before the participant joined | server | "N earlier than your join time" |
| Ended after the sprint window (when a challenge has one) | server | "N after the time window" |

## Failures that reject the whole submission
Nothing is stored and the nonce is not consumed beyond what the check requires.

- Expired, reused or wrong-account request nonce (anti-replay)
- Missing or invalid device binding; one install per reward account per challenge
- Evidence already awaiting review or approved for this account and challenge
- Any record already used by another submission or another account (record hash registry)
- Near-duplicate intervals matching another account's evidence (30% or more of steps)
- Implausible rates or malformed payloads (validation of every record)
- Totals outside the safe range, or below the challenge target after exclusions (the real number is shown)
- No qualifying entries remain after exclusions

## Review
The reviewer must confirm (a checkbox, enforced as a required true value by the server) that they compared the records with the participant’s Health Connect history on the participant’s device. The server cannot verify that comparison. Hard checks cannot be overridden; every action is audited. See EVIDENCE_AUDIT.md.
