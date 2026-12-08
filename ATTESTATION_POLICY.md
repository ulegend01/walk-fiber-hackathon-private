# Walk activity verification and Android integrity policy

Walk distinguishes a trustworthy app/device signal from evidence that movement occurred. Neither Android Play Integrity nor Android Key Attestation proves that a person physically walked.

## Practical anti-cheat controls

Fitness reward services commonly require a connected activity source, monitor unusual activity, and ask a participant for additional tracker evidence when a pattern is flagged. StepBet publicly describes this approach and excludes manually added entries from reward games in its troubleshooting guidance ([StepBet FAQ](https://stepbet.com/faq), [StepBet troubleshooting](https://stepbet.com/troubleshooting)). Walk uses those broad controls without claiming to know competitors’ private detection systems.

Health Connect exposes `dataOrigin`, record IDs, timestamps and `recordingMethod`. The recording method distinguishes unknown (0), actively recorded (1), automatically recorded (2) and manual entry (3). Android documents that the method is client supplied and that `dataOrigin` names the source app; these are useful anti-cheat signals, not cryptographic proof ([Health Connect metadata](https://developer.android.com/health-and-fitness/health-connect/metadata), [Metadata API](https://developer.android.com/reference/kotlin/androidx/health/connect/client/records/metadata/Metadata)).

The Android Health Connect API recommends aggregation for cumulative step totals because `aggregate()` handles source deduplication better than summing raw `StepsRecord` rows ([Read aggregated data](https://developer.android.com/health-and-fitness/health-connect/aggregate-data)). Walk’s Today screen uses aggregation for its private display. Reward evidence reads source records because it also needs their IDs, origins, intervals and recording methods; ambiguous overlapping records are rejected rather than added together.

## Implemented record checks

The authenticated production ingestion route and the separate testnet review route accept record-level Health Connect evidence, never a user-entered daily total. The server:

- requires a source record ID, app origin, time zone, time-zoned interval, positive step count and recording method 1 or 2;
- rejects manual and unknown recording methods, missing metadata, Walk-generated records, invalid dates, future timestamps and records outside the applicable date window;
- rejects intervals that cross local midnight until the client can split and preserve them unambiguously;
- rejects overlapping intervals within a submission and, for production ingestion, against previously accepted intervals;
- rejects a rate above [ACTIVITY TOTAL REDACTED]/minute, more than [ACTIVITY TOTAL REDACTED] per local day, more than 500 records in a submission, or a production record whose previously accepted content has changed;
- requires a fresh one-use server nonce and stores a hash of each accepted source record, so the same record cannot add steps again under a new request nonce.

These thresholds are conservative anomaly screens. They can reject legitimate unusual records and do not detect every form of spoofing. A source app can write Health Connect metadata, a modified client can submit altered JSON, and a device may be rooted. The device and source metadata must not be described as proof of physical movement.

Production ingestion still requires an off-device attestation verifier bound to the authenticated account, nonce and complete record payload. This checkout has no production verifier URL/key or client token provider configured; the production route therefore remains fail-closed. Device attestation does not waive record checks.

## Isolated testnet human-review policy

`backend/runtime/testnet-demo-policy.json` is an ignored, host-local configuration file. It enables `human-review-v1` only for one challenge, up to five exact participant account IDs and up to two exact sponsor-reviewer IDs. Participants and reviewers must be different; reviewer access also requires the account to own that funded challenge as a host-authorized `sponsor`. The current configuration contains the already funded testnet challenge, its one existing participant, and its distinct sponsor. No email, password, wallet key or health record ID is stored in this file.

The policy is effective only when the backend is explicitly operating on CKB testnet. It stores evidence in separate `testnet_demo_activity_*` tables, never in the production `verified_activity_records` ledger. The challenge page requires the participant to choose **Share Health Connect activity for test review**. The sponsor must sign in separately, inspect the dates, source, recording method and activity against the Health Connect history on the same physical device, then explicitly approve or decline. A participant cannot review their own evidence; an approval is refused below the funded challenge target. An approval is logged and is still limited to that challenge/account allowlist. The ordinary duplicate-claim, amount, budget and Fiber receipt checks remain in force.

This is a trust-based demonstration policy, not automated activity attestation. The server cannot independently prove that the sponsor opened Health Connect, or that the client-submitted record JSON came directly from the Android API. The participant and sponsor accounts are separately authorized but may be controlled by the same project owner. Testnet tokens have no real-world value. Do not use this policy for public contests, production assets or unattended payouts. If human comparison is unavailable or inconclusive, decline the evidence and leave the reward unclaimed.

## Android attestation compatibility

The Xiaomi 13T currently reports Android 16 / API 36 and Android hardware-keystore/app-attestation package features. The SDK feature list did not report a StrongBox keystore feature. This establishes platform capability only; Walk has not generated or remotely verified a hardware-backed key-attestation chain on this phone.

Play Integrity can be called by an app installed outside Play, but a sideloaded build can receive `UNLICENSED` and `UNRECOGNIZED_VERSION`; Walk must not reinterpret those verdicts as Play recognition or licensing ([Play Integrity setup](https://developer.android.com/google/play/integrity/setup), [integrity verdicts](https://developer.android.com/google/play/integrity/verdicts)). Production Play policy requires Play distribution and server validation of freshness, request hash, app identity/signing and accepted device verdicts.

Android Key Attestation is independent of Play installation and can be evaluated for a sideloaded APK if the specific device/keychain supplies an accepted hardware-backed chain. It requires a native Android Keystore bridge and off-device verification of the full certificate chain, Google trust root, security level, verified boot/key properties and current revocation status ([Android Key Attestation](https://developer.android.com/privacy-and-security/security-key-attestation)). Walk has not implemented that bridge or a certificate verifier. Even a valid TEE/StrongBox result proves key/device properties only; it does not prove that steps were genuine.

## Current release boundary

- Local Today activity: the user previously confirmed real Health Connect synchronisation on the Xiaomi; this log and the server do not retain that step count.
- Record-level anti-cheat: implemented and covered by isolated backend validation tests; a real-device submission remains pending the user’s explicit tap in the new testnet review flow.
- Testnet sponsor funding: one existing real CKB testnet payment funds the challenge; no new funding or channel action is part of this change.
- Reward claim and payout: remain locked until genuine evidence is submitted, the separate sponsor account compares it on the phone and approves, and the participant supplies a correctly sized CKB testnet invoice. No claim or payout is asserted by this policy implementation alone.
- Production: remote attestation is unconfigured; production reward ingestion remains denied. The debug-signed sideload is not a production distribution artifact.

## Ambiguous records, release 1.2.2

- The Android client submits Health Connect records exactly as returned. It excludes (never edits, splits or apportions) manual/unknown-method records, records without metadata, records crossing local midnight, and every record overlapping another (same or different source). Exclusion can only lower a total.
- The client also compares the submitted total with Health Connect's own de-duplicated `aggregateRecord` total and refuses to upload if it is larger. Participants must consent in a dialog before any upload and are told how many entries were left out.
- Evidence below the challenge target is refused before storage. A declined review releases its record hashes so genuine, longer evidence can be resubmitted; approved evidence keeps its hashes consumed.
- None of this proves physical walking. It reduces accidental double-counting and trivial manual entry. The server still cannot verify that client JSON came from the Android API, and sponsor approval is a trust-based human check restricted to the testnet allowlist. Production remains fail-closed.

## Source selection policy `platform-sensor-first-v1` (release 1.2.4)

Several apps can write step data for the same walking (observed on the test phone: Google Fit and the phone's own sensor, both method 2). Health Connect de-duplicates by user-set source priority; Walk uses the following fixed, deterministic policy for testnet review evidence:

1. Each source (`dataOrigin`) is evaluated on its own. Manual/unknown-method, metadata-less, midnight-spanning and self-overlapping records are excluded from that source.
2. Exactly one source is submitted, with its records unmodified. Records of every other source are left out; they are never merged, apportioned or added.
3. Choice is by **rank, not by step count**: rank 0 is the phone's platform step sensor (`com.android.healthconnect.phone*`); rank 1 is any other app. A rank-0 source with any unambiguous record is always chosen, even if another app reports more steps. A lower rank is used only when no higher-ranked source has a usable record. Step totals only break ties within the same rank, then package-name order.
4. The submission is refused if its total exceeds Health Connect's own de-duplicated aggregate for that origin, or if it is below the challenge target (nothing stored).

Other guarantees: only records inside the challenge dates qualify (client query window and server validation); overlap within a submission is rejected; a record that backed an approved or pending review can never back another (hash is per user/source/record, not per challenge); a declined review releases its records; one claim per participant per challenge.

Dashboard vs reward totals: the Today screen shows everything Health Connect reports and is never altered. Reward-eligible steps are a separate, smaller figure (one source, challenge dates only, unambiguous entries, sponsor-approved). The challenge screen labels them "Reward-eligible steps" and explains the difference.

Limits: the rank-0 preference is a heuristic. A rooted device or a malicious app can still write plausible data, and the server cannot verify that submitted JSON came from the Android API. This is a trust-based testnet policy, not proof of physical movement, and must not secure real value.

## Payout worker note

The reconciliation worker previously called the public CKB RPC every ~30 seconds even with no claim pending and discarded the error text, producing unexplained "reconciliation tick failed" lines on transient network faults. It now returns immediately when no claim is queued or paying, and logs a timestamp plus a sanitized reason otherwise. Payment sends remain single-attempt per claim.
