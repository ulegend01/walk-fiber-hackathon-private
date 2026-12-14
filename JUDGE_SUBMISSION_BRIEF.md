# Walk — judge submission brief

## Product

Walk is an Android walking and community fitness app. It turns daily step goals into a private habit first, then lets people opt into social challenges and sponsor-funded rewards. Rewards are optional; ordinary activity tracking, goals and free challenges work without a wallet.

## Problem and audience

The initial audience hypothesis is people who want a low-friction way to build a walking routine with friends or a local group. Community organizers and brands are possible challenge sponsors. This is an early hypothesis, not a validated market segment or revenue forecast.

The World Health Organization estimates 31% of adults worldwide—about 1.8 billion people—were insufficiently active in 2022. This is broad context for the problem, not Walk's addressable market or evidence of demand. [WHO, 26 June 2024](https://www.who.int/news/item/26-06-2024-nearly-1.8-billion-adults-at-risk-of-disease-from-not-doing-enough-physical-activity)

## Product status

The Android app includes Health Connect step retrieval, daily goals and activity history, free and sponsored challenges, communities, invitations, leaderboards, a persistent account service and an optional custodial testnet Wallet. Recent user-confirmed phone tests covered real Health Connect sync, joining a challenge, creating and accepting a community invite, and seeing the two test accounts in the community. Those accounts were owner-controlled or assisted, not independent users.

Version 1.4.11 is an unpublished release candidate. The Google Drive APK remains the approved primary distribution path; publishing or replacing it requires owner approval. See `RELEASE_CANDIDATE_RECORD.md` for exact build provenance and validation status.

## Fiber integration

Walk's backend talks to two local Fiber testnet nodes. The mobile app never receives Fiber RPC access; ports 8227 and 8237 remain private. A sponsor's Wallet funding reserves a challenge budget in Walk's ledger. After a participant joins, submits activity and receives human approval, the backend can pay an exact invoice over Fiber. The fixed-reward flow has one reconciled 0.1 CKB testnet payment. The payment hash, sender/receiver confirmation, receipt, budget and ledger treatment are recorded in `FIBER_EVIDENCE_SUMMARY.md`.

Campaign reservations, milestone credits and Wallet bookkeeping are internal ledger operations. They are described separately from real Fiber transactions. Testnet CKB has no real monetary value.

## Architecture

- **Android:** Expo, React Native and TypeScript; Health Connect provides step totals. Activity stays on device unless a user chooses to submit challenge evidence.
- **Backend:** Node.js service with persistent SQLite accounts, communities, challenges, a double-entry reward ledger and Fiber payment reconciliation.
- **Payments:** Fiber v0.11.0-rc2 testnet nodes; the backend validates invoice network and amount, records idempotent payment state, and does not blindly resend an uncertain payment.
- **Website:** the approved design is locked. Claude owns deployment and the remaining web tasks; external judge access has not been independently verified in this release pass.

## Validation and adoption

Automated checks on the release-candidate source passed: 159 tests, TypeScript, and 71 isolated website/API integration checks. Lint has 16 remaining style/unused-code warnings and no errors. A fresh Gradle APK build is recorded in the release record once it completes. The exact candidate still needs physical-device validation; no ADB device was connected during this pass.

The read-only account review found nine accounts: one founder, one internal tester, one assisted tester, two synthetic and four unclassified. None is marked independent. Unclassified accounts remain unresolved; they are neither counted as independent nor dismissed as fake. Three recently active install IDs do not prove three independent people. No product-market fit, revenue or independent adoption claim is supported yet.

## Business model

Potential future revenue could come from sponsors funding community challenges or paying for campaign services. No sponsor revenue, paid demand, CAC, LTV or recurring retention has been verified. Wallet rewards remain testnet-only and the product should stay useful without them.

## Security, privacy and limitations

- Health Connect source and replay/overlap checks help assess submitted activity; they do not prove physical movement. Human review is not device attestation.
- Hardware-backed device attestation is not implemented as a verifier. Device integrity would not itself prove that a person walked.
- Wallet custody and payouts are testnet demonstrations, not production monetary services. The APK is debug-signed, not production-signed.
- The API, Fiber nodes and public route depend on the owner's always-on computer and network. External judge access and recovery from a full host outage remain open.
- Direct fixed-reward Fiber payout is verified. Direct milestone-to-Fiber payout is not implemented; milestone rewards credit the internal Wallet.
- No independent user cohort, external sponsor, mainnet payment, or movement-proof claim is presented.

## Submission items still needing the owner

The organizer requires a working demo, hosted interface, video, team details, market and go-to-market explanation, Fiber technical breakdown, AI-use disclosure and CKBoost submission. Confirm eligibility with the organizer: Walk's first commit predates the hackathon start date, while the announcement says only new projects are eligible without defining a cutoff. Add the confirmed team and eligibility answers; do not infer them.

Official announcement: [Fiber Network Product Hackathon](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371). Internal target: 17 Dec 2026; official deadline: 18 Dec 2026, 23:59 UTC.