# Walk — judge submission brief

## Product and problem

Walk helps people make walking a repeatable habit through private daily goals first, then optional friends, communities, challenges, and sponsor-funded rewards. It targets people who want a simple walking routine with social accountability; community organizers and brands are possible sponsors. This is an audience hypothesis, not validated market demand or a revenue forecast.

The World Health Organization estimated that 31% of adults worldwide—about 1.8 billion people—were insufficiently active in 2022. This is context for the problem, not Walk’s addressable market. [WHO, 26 June 2024](https://www.who.int/news/item/26-06-2024-nearly-1.8-billion-adults-at-risk-of-disease-from-not-doing-enough-physical-activity)

## Product functionality

The Android app reads step totals from Health Connect after permission. It supports daily goals, records, achievements, activity history, shared accounts, communities, invitations, memberships, challenges, challenge progress, and leaderboards. Free fitness use does not require a wallet.

The sponsored challenge flow covers campaign setup, sponsor authorization, funding state, participation, actual Health Connect evidence, server-side checks, separate human review, eligibility, reward claim, payment state, and receipt. Version 1.4.11 rc2 is distributed through the public Google Drive link on the product site; see `RELEASE_CANDIDATE_RECORD.md`.

## Fiber integration and accounting

Walk’s Node.js service talks to two existing Fiber v0.11.0-rc2 testnet nodes on loopback. RPC ports 8227 and 8237 are private. The mobile client never receives Fiber credentials or direct node access.

One 0.1 CKB testnet reward payment is reconciled end to end. The payment hash, Node B sender success, Node A matching invoice-paid state, Walk receipt, and ledger treatment are in `FIBER_EVIDENCE_SUMMARY.md`. A 0.2 CKB campaign budget was reserved from the sponsor’s Walk Wallet in Walk’s internal ledger. That reservation is not a Fiber transfer. Wallet deposits and Wallet credits are accounted for separately from external Fiber payments.

## Architecture

- **Android:** Expo, React Native, TypeScript, and Health Connect. Step totals stay on device until a user elects to share challenge evidence.
- **Backend:** Node.js service, persistent SQLite, authenticated accounts, challenge and community APIs, reward ledger, and payment reconciliation.
- **Rewards:** two owner-operated Fiber testnet nodes; exact invoice amount/network validation, idempotent claim state, and reconciliation rather than blind resends after uncertain payment outcomes.
- **Hosting:** the Walk API is routed over HTTPS by Tailscale Funnel to loopback port 8787. The current host is a laptop; availability depends on this computer and its network. `/health` returned 200 and unauthenticated `/v1/me` returned 401 during this validation. That does not establish availability from every judge network.
- **Website:** approved visual design remains locked. The approved website is hosted at https://walk-fitness.pages.dev/. Its live shared features depend on the operator-hosted API.

## Validation and adoption

The release-source checks recorded 159 passing tests, a clean TypeScript check, and isolated site/API checks. Expo lint exits successfully with 16 remaining nonfunctional style/unused-code warnings. Fresh APK build, certificate, checksum, and physical-device result are recorded in `RELEASE_CANDIDATE_RECORD.md`.

Nine database accounts were reviewed read-only and pseudonymized in a separate confidential account report. Classifications include owner-controlled, assisted, synthetic, internal tester, and unresolved accounts. None is verified independent. Unclassified accounts are not counted as fake or independent. Two accounts were user-confirmed to share a community through an invitation and appear in its member list; this is assisted/owner-controlled validation, not an independent cohort.

No product-market fit, independent adoption, sponsor revenue, paid demand, CAC, LTV, or retention claim is supported.

## Business model

Potential revenue could come from sponsors funding campaigns or paying for campaign services. There is no verified sponsor revenue. Walk should remain useful without rewards.

## Security, privacy, and limitations

- Default Wallet, sponsor, and reward permissions in the access policy require approval. Host-controlled provisioning grants the dedicated testnet sponsor role. The open-access mode in automated tests uses an isolated in-memory/test service; it is not production policy.
- Reward evidence requires actual Health Connect records and server checks; manual entry does not qualify. Human review is used. Health Connect and device integrity do not prove that someone physically walked.
- Hardware-backed device attestation is not implemented as an activity-authenticity verifier. Device integrity, if added, would still not prove movement.
- Wallet custody and Fiber payouts are testnet-only. Testnet CKB has no real monetary value. The app is debug-signed, not production-signed.
- The fixed reward can pay directly over Fiber. Milestone credits are internal Wallet accounting; direct milestone-to-Fiber payout is not implemented.
- The single-host API and current HTTPS route are not a production availability design. The service must be monitored and the laptop must stay online.
- The sanitized history deliberately excludes personal screenshots, private account reports, and the old APK with a local build path. Privacy-redacted evidence is summarized, so judges should use the live demo for the activity-review screen.

## Completed vs. planned

**Completed:** Android application and Health Connect integration; persistent shared service; community invitations and membership; free/sponsored challenge lifecycle; one reconciled direct testnet Fiber reward payout; API authentication; release validation in progress.

**Planned or incomplete:** production signing and hosting; independent external-user validation; production-grade movement authenticity; hardware-backed attestation verifier; direct milestone-to-Fiber payouts; externally verified judge website; production monetary service.

## Organizer and submission items

The organizer’s announcement requires a working demo, hosted interface, demo video, team details, audience/market and PMF discussion, acquisition and go-to-market plans, Fiber technical explanation, roadmap, AI-use disclosure, and CKBoost submission. Current status and owner approvals are tracked in `SUBMISSION_READINESS.md`.

Walk’s first commit predates the hackathon start date. The announcement says only new projects are eligible but the cutoff is unclear; obtain an organizer ruling before claiming eligibility. [Official hackathon announcement](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371)