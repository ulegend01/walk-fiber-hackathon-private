# Demonstration and reproduction

## Safe demonstration path

1. Use the owner-approved Google Drive APK. The current public APK remains 1.4.10 until the 1.4.11 candidate is physically validated and approved.
2. Keep the Walk API available through its approved HTTPS route. Fiber RPC ports 8227 and 8237 remain loopback/private; do not expose them to judges or the internet.
3. Sign into a real test account in Walk. To verify activity, use a physical walk and a genuine Health Connect sync; do not type, import or replay step totals.
4. Open the funded fixed-reward challenge and inspect its dates, completion rule and existing sponsor budget. Join only if the campaign remains open and the test account is authorized.
5. For a new claim, submit actual Health Connect evidence and require a separate human sponsor review. Do not use an owner account to approve its own evidence.
6. The previous 0.1 CKB Fiber payment is already complete. Demonstrate its existing receipt and node confirmations from `FIBER_EVIDENCE_SUMMARY.md`; do not send another payment just to repeat the demo.
7. For social validation, two real accounts have already joined the same community through a shared invitation and appeared in its member list. They are owner-controlled/assisted accounts, not independent testers.

## Re-run automated checks

From the repository root:

```sh
npm test
npx tsc --noEmit
npx expo lint
node --no-warnings backend/test-env/site-verify.mjs
```

Expected results for the recorded candidate source: 159 tests pass, TypeScript exits 0, lint exits 0 with 16 non-blocking warnings, and the isolated site/API suite reports 71 passing checks. The release record identifies the build to which those results apply.

## Network and privacy

The phone calls the Walk HTTPS API. Fiber credentials, node keys and RPC ports stay on the operator host. Only explicitly submitted challenge activity is shared for human review. Use testnet balances only; they have no monetary value. Do not use fixture APKs or mock Fiber services as evidence of live payments.