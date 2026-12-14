# Walk — Fiber hackathon product

Walk is an Android walking app built around real Health Connect steps, personal goals, and walking with other people. A wallet is optional. The reward demonstration uses CKB testnet through Fiber; it is not a real-money service.

## What is implemented

- Android onboarding, local profile and goals, activity history, achievements, and Health Connect step retrieval.
- Shared accounts, communities, invitations, memberships, challenge participation, and leaderboard APIs backed by SQLite.
- Free and sponsored challenge flows with dates, completion rules, progress, human review of reward evidence, claims, and receipts.
- Fiber testnet invoices and payments through private local nodes. Fiber RPC is not exposed to the phone or public route.

## Verified evidence and limits

The project has one reconciled direct Fiber payout of 0.1 testnet CKB. The sender reported success, the receiver marked the matching invoice paid, and the Walk receipt carries the same payment hash. Challenge-budget reservation and Wallet credits are internal ledger entries; they are not Fiber payments. The evidence summary explains the accounting and what is still not independently verifiable.

Real Health Connect records, overlap/replay checks, and a separate human review were used in the reward demonstration. These checks do not cryptographically prove physical movement. The demonstration accounts and both Fiber nodes were owner-controlled or assisted; no independent-user adoption claim is made.

The backend’s code defaults Wallet, sponsor, and reward access to approval. Host-controlled provisioning grants sponsor access. The intentionally open policy appears only in isolated tests and must not be used as production configuration.

## Judge documents

- [Product, audience, architecture, business model, validation, and limitations](JUDGE_SUBMISSION_BRIEF.md)
- [Fiber payment and ledger evidence](FIBER_EVIDENCE_SUMMARY.md)
- [Release 1.4.11 provenance and validation](RELEASE_CANDIDATE_RECORD.md)
- [Safe demonstration and reproduction steps](DEMO_REPRODUCIBILITY.md)
- [Submission checklist and open approvals](SUBMISSION_READINESS.md)
- [Sanitized history and scan scope](SANITIZATION_REPORT.md)
- [Secret and binary scan results](SECURITY_SCAN_SUMMARY.md)

## Release and hosting status

Version 1.4.11 is an unpublished candidate. Google Drive remains the approved APK distribution route; do not replace the published APK until the owner approves the final record. The approved Tailscale Funnel maps HTTPS to the Walk API on loopback port 8787; Fiber RPC ports remain private. This laptop and its network must remain online for the current service. Website deployment remains with Claude and is not changed by this package.

The sanitized repository is local-only and has no GitHub remote. Ask the owner before creating a remote or uploading any branch.

## Reproduce automated checks

From the repository root, with Node.js 22 and the lockfile dependencies installed:

```powershell
npm ci
npm test
npx tsc --noEmit
npx expo lint
node --no-warnings backend/test-env/site-verify.mjs
```

The release record gives the tested commit and actual results. The site/API test harness uses isolated test data and mock Fiber; it is not evidence of live payment.

