# Walk product audit — 2026-12-07

This audit covers the source at the preserved `731e22a` milestone and the next-phase remediation. “Verified” means exercised by an automated test or genuine external evidence; it does not mean a pending device or deployment gate has passed.

## Mobile flows

| Area | Working | Remediation in this phase | Remaining external gate |
|---|---|---|---|
| Entry and onboarding | Local profile, validation, goal persistence and private-mode routing | Premium visual system and consistent action states | Physical-device visual QA |
| Today | Real Health Connect aggregate query, seven-day history, streaks and local persistence | Distinctive progress ring, clearer connection state and weekly rhythm | Xiaomi connection; native attestation before shared upload |
| Shared account | Registration, login, SecureStore token and sign-out | Network timeout/retry messaging | Public HTTPS API URL |
| Challenges | Free join, sponsored list and join | Per-user joined/claimed state, funding-status action, humane reward language, loading/error/empty states | Hosted API and real attested participant activity |
| Sponsor | Genuine backend funding invoice | In-app polling/activation action and explicit pending/active states | Sponsor role on hosted account; testnet wallet payment |
| Claims | Exact invoice validation, claim history and payout receipt fields | Eligibility preview with verified progress and explicit transaction states | Attested activity and an independent payout invoice |
| Communities | Local/shared creation, invitation issue/accept and leaderboard | Selectable circles rather than hard-wiring the first community; synchronisation states | Hosted API and multiple real signed-in clients |
| Profile | Local goal, shared-account state and sign-out | Copy and hierarchy cleanup | Device QA |
| Navigation | Expo Router stack/tabs | Recognizable fitness icons and refined tab treatment | Device QA/accessibility pass |

## Backend integrations

- Accounts, opaque sessions, role boundaries, communities, expiring invitations and synchronized membership are implemented.
- Leaderboards aggregate only `verified_activity` rows whose source constraint is `health-connect`.
- Challenge funding uses a genuine receiver invoice and activates only after the exact invoice is `Paid`.
- Per-user challenge list state and an eligibility endpoint now expose joined, claimed, verified-step and target state without trusting the client.
- Claims reserve budgets atomically; unique constraints block duplicate user/challenge claims and reused payout hashes.
- The payout worker is administrator-only, checks prior payment state, and is retry-safe.
- Mobile requests now have a 15-second timeout and actionable connection errors.
- The public product landing page is served by the same HTTP service; Fiber RPC remains a loopback-only server dependency.

## Truthful limitations

- The Xiaomi is not currently visible to ADB, so real device activity upload and visual QA have not been completed.
- The HTTPS service is prepared but not publicly deployed: Railway is installed but unauthenticated, and a generic Railway container cannot reach the private local Fiber RPC. A co-located host/private network and domain credentials are required.
- The existing installable APK is debug-certificate signed. A dedicated release key is required for the sideload attestation allowlist and all public distribution.
- Google Cloud/Play Integrity credentials and the native token provider are not configured. The backend therefore continues to reject shared activity rather than accepting unverified steps.
- The full genuine funding path is proven. The full reward payout path is proven with an adversarial mock Fiber boundary, but a new live payout is intentionally not attempted until real attested activity exists.
