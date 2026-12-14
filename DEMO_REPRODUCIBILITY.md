# Demonstration and reproduction

## Safe judge flow

1. Use the owner-approved Google Drive APK only. Version 1.4.11 is an unpublished candidate until its build record and physical-device validation are complete and the owner approves publication.
2. Keep the Walk API available over the approved HTTPS route. It proxies only to the Walk API on loopback port 8787. Fiber RPC on 8227 and 8237 remains private.
3. Sign in with an authorized test account. For activity evidence, use a real walk and genuine Health Connect sync; do not enter, import, replay, or fabricate steps.
4. Open the already funded fixed-reward challenge and review its actual dates, completion rule, and budget. The 0.2 CKB campaign allocation was reserved in Walk's internal ledger; do not describe that reservation as a Fiber transfer.
5. Inspect the genuine Health Connect evidence and separate human review/eligibility state. Personal activity values and raw evidence are kept local and should not be shown without participant consent.
6. Demonstrate the existing completed 0.1 CKB payout using the Walk receipt and matching sender/receiver confirmation documented in `FIBER_EVIDENCE_SUMMARY.md`. Do not initiate another payment.
7. Show community membership and invitation with the two already-tested accounts. Disclose that this was owner-controlled/assisted validation, not independent user adoption.

## Automated checks

For the exact source commit in `RELEASE_CANDIDATE_RECORD.md`, reproduce from the repository root with Node.js 22:

```powershell
npm ci
npm test
npx tsc --noEmit
npx expo lint
node --no-warnings backend/test-env/site-verify.mjs
```

The recorded release source results are 159 passing tests, TypeScript exit 0, Expo lint exit 0 with 16 non-blocking warnings, and 71 passing isolated API/site checks. The test harness uses disposable data and mock Fiber; it is not live-payment evidence.

## Service and privacy

The handset contacts the Walk HTTPS API; Fiber credentials and RPC stay on the operator host. Current preview hosting depends on the owner's Windows laptop and network. Health Connect data stays on-device unless the user shares challenge evidence. Testnet balances have no monetary value. Do not trigger a payout as part of a judge demo.
