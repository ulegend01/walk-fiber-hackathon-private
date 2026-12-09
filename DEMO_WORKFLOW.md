# Walk external testnet demo

## Hosted preview

- Product and live web experience: `https://[HOSTNAME REDACTED]/`
- Android package: `https://[HOSTNAME REDACTED]/download/android` (currently Walk 1.2.4, GET/HEAD, public; release candidate 1.3.0 is built but not yet published, see DEVLOG.md)
- API health check: `https://[HOSTNAME REDACTED]/health`
- The Windows host must be online. Tailscale Funnel exposes only the Walk API on loopback port 8787. Fiber RPC ports 8227 and 8237 remain private.

The web preview supports account creation/sign-in, sponsored challenge discovery/joining, community creation/discovery/invitations/membership/leaderboards, sponsor challenge funding and reward receipt history. Health Connect activity is available only in the Android app.

## Participant and sponsor flow

1. Install the APK from the link above. Sign in with the participant account that joined `Walk Together: 10K Steps`. Walk requests read-only Health Connect step access if it has not already been granted.
2. Open Challenges → **Walk Together: 10K Steps**. Read the **Testnet demonstration · human review** explanation. If the participant has genuine Health Connect records within the challenge dates, tap **Share Health Connect activity for test review**. Walk sends source record IDs, source package names, record methods, time intervals and counts through the HTTPS API. The server hashes record IDs and stores only grouped review summaries; raw IDs are not saved.
3. Switch to the separate sponsor account on the same phone. Open the same challenge and inspect the pending evidence. In Android Health Connect, compare the shown dates and source with the participant’s actual step history. Approve only if that comparison supports the submitted recorded activity. Otherwise decline it. This sponsor decision is an explicit human check, not an attestation verdict.
4. Switch back to the participant. Refresh the challenge and confirm the activity review and eligibility state. A successful human approval does not guarantee eligibility unless the recorded activity meets the funded challenge target.
5. Only after Walk reports eligible, generate a CKB testnet receive invoice for the exact displayed reward amount in a testnet wallet the participant controls. Enter it in Challenge → Claim reward. Never paste a wallet seed, password or private key into Walk or chat.
6. Open You → Rewards → Reward history. A real payout is complete only when Walk displays Fiber-confirmed `paid` status, a Fiber payment hash, a reduced remaining budget and the corresponding settled receipt. Save the payment hash in `FIBER_TESTNET_PAYMENT_PROOF.md` only after confirming it from the Fiber RPC and backend database.

If evidence is manual/unknown, missing source metadata, repeated, overlapping, outside the challenge dates, unusually fast, or over the daily review limit, Walk rejects it. Check the selected source in Health Connect and collect new genuine activity; do not edit records, invoke APIs with hand-built totals or approve evidence that cannot be compared on-device. A client can still forge submitted JSON, so this process is testnet-only and requires an authorized sponsor to check the phone. If the comparison is inconclusive, decline and do not claim.

## Restart and verification procedure

The persistent `WalkDemoApi` scheduled task launches `backend/start-demo-service.mjs api` at sign-in and on its recovery interval. It opens the existing `backend/data/walk.sqlite`; do not delete, replace or reinitialize this database. The ignored `backend/runtime/testnet-demo-policy.json` limits the human-review policy to the funded challenge and designated accounts. A server restart adds schema tables if absent and preserves existing activity, memberships, claims, Fiber channels and payment evidence.

After an API or network interruption, verify the stable host:

1. Open `https://[HOSTNAME REDACTED]/health` and confirm `{"status":"ok"}`.
2. Open `https://[HOSTNAME REDACTED]/` and confirm the product preview loads; the APK endpoint should return an Android package.
3. Confirm an unauthenticated `/v1/challenges` request returns 401. Never open or forward ports 8227/8237.
4. Confirm Fiber node identities/channels on their existing ports without restarting a healthy node or opening another channel.

## Security and demo limits

- All reward amounts and payments in this walkthrough use CKB testnet and have no real-world value.
- This sideloaded debug-signed APK has no production Play Integrity verifier or Android Key Attestation verifier.
- The testnet sponsor and participant are separate Walk accounts but may be owned by the same person. Human comparison is required and cannot be enforced cryptographically.
- Health Connect source package and recording-method fields are writer-supplied metadata. They help reject manual/unknown entries and find suspicious records, but cannot prove physical movement.
- Production reward ingestion remains fail-closed. Do not enable human review for production assets or accounts.
- Tailscale Funnel runs from the local Windows computer; the preview is not an always-on commercial host. Keep Fiber RPC and keys private.
