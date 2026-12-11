# Founder learning guide: understand Walk well enough to defend it

How to use this: do not memorise answers. For each section, open the named file, find the named function, and read it with the explanation beside it. Then run the test that covers it. If you can explain a function in your own words and say what breaks if it were deleted, you understand it. Line numbers drift; search for the function name.

Honesty rule for judges: say what is **genuine Fiber**, what is the **internal ledger**, and what is **testnet human review**. Walk's strengths are real; its limits are stated in `EVIDENCE_AUDIT.md`.

---
## 1. The whole system in one picture
```
Phone (Expo / React Native app)               Walk API (Node 22, one process)            Fiber (CKB testnet)
 ├ local SQLite: steps, goals, streaks  ──►    backend/src/server.mjs                     Node A :8227  (faucet payer, "user wallet")
 ├ Health Connect reader                       http-server.mjs  (routes)                  Node B :8237  (Walk's backing node)
 └ screens (app/*)                             walk-service.mjs (accounts, campaigns,     one A↔B channel (399 CKB)
        │  HTTPS (Tailscale Funnel)            evidence, claims) · wallet.mjs (ledger)
        └──────────────────────────────►       faucet.mjs · admin*.mjs (loopback only)
                                               SQLite file backend/data/walk.sqlite
```
Personal fitness data stays on the phone unless the user chooses to join something shared. The server holds accounts, campaigns, evidence summaries and the money ledger.

## 2. App structure (React Native / Expo)
* Routes are files in `app/` (Expo Router): `app/(tabs)/` has Home, Activity, Challenges, Social, You; `app/challenges/[id].tsx` is the campaign page; `app/review/[id].tsx` is the sponsor review; `app/claims.tsx` is rewards; `app/wallet*.tsx` the wallet.
* Anything non-visual is in `src/`: `src/api/client.ts` (HTTP + token), `src/data/` (local database and caches), `src/domain/` (pure logic, easy to test), `src/health/` (Health Connect), `src/components/` (shared UI, share cards).
* Android specifics: Health Connect permission `READ_STEPS` is declared in `app.json`; the native build is generated (never edit `android/` by hand). Release builds are `gradlew assembleRelease`, signed with one keystore; the certificate fingerprint ends `…3b9c`.

## 3. Health Connect and local activity storage
* `src/health/activity.ts`: `stepAccess` (is permission granted?), `requestStepAccess`, `syncRecentHistory` (reads recent days into local SQLite), `loadEarlierHistory` (older days), `readHourlySteps`.
* Health Connect aggregates steps across apps; Walk reads **records** (start, end, count, source app, recording method) for evidence, not only totals.
* Local storage: `src/data/database.ts` (expo-sqlite). Days, goals, challenge joins for free challenges. No server needed.
* Ask yourself: why not store everything on the server? (Privacy, offline use, nothing to leak.)

## 4. Accounts and authentication
* `walk-service.mjs`: `register`, `login`, `createSession`, `authenticate`. Passwords are hashed (`hashPassword`, `verifyPassword` in `security.mjs`); sessions are opaque random tokens stored hashed; the app keeps its token in secure storage.
* Admin is a separate, loopback-only listener (`admin-private-listener.mjs`) with its own credentials and an authenticator code. It is never exposed to the internet.
* Limits: no email verification, no password reset by email (an operator tool exists). Say so.

## 5. Device ownership and activity ownership
* Each app install has an id (`src/data/install.ts`). For review evidence the server binds one install to one account per challenge (`testnet_demo_device_bindings`) and registers every Health Connect record hash (`testnet_demo_record_registry`), so the same record cannot back two accounts or two submissions.
* What it does **not** do: prove the phone is real. A modified phone could invent records (stated in the limitations list shown to sponsors).

## 6. Sharing
* Cards are React components in `src/components/share-art.tsx` (4 styles, Post 1080×1350 and Story 1080×1920). `share-card.tsx` renders to PNG with `captureRef`, saves with `expo-media-library`, shares the image with `expo-sharing`, and sends links as text with the system share sheet (Android cannot attach image and text together with these libraries).
* Public campaign pages: `backend/src/campaign-page.mjs` served at `/c/<id>`; they carry the QR/link that brings a new user to the app (`campaignIntent.ts` remembers the campaign across install and sign-up).

## 7. Campaign rules and milestone maths
* Creating: `createSponsoredChallenge` (walk-service). Rules live in `campaign-rules.mjs`: `planMilestones` (cost of a ladder, `maxRewarded × sum` or top tier), `claimableMilestones` (which tiers a person can claim given steps and what they already claimed), `fixedRewardSlots` (how many fixed rewards the budget funds).
* Two milestone modes: **cumulative** (every tier you reach pays) and **highest-only** (only the top tier you reach pays, once the campaign ends or you hit the top).
* Lifecycle states (upcoming, open, full, ended, closed) come from one function, `campaignLifecycle` in `campaign-lifecycle.mjs`, so the list, detail, public page and share image agree.
* Tests: `campaign-rules.test.mjs`, `claims-regression.test.mjs`.

## 8. Participant reservations
* Joining a "reserved-at-join" campaign (`joinChallenge`) creates a row in `reward_places` that reserves the participant's maximum entitlement inside the campaign's escrow. Nobody can use that money. This is why "3 of 4 places left" is a promise, not a hope.
* On claim, the reserved amount is consumed; highest-only releases the unused tiers. Reservations are part of escrow, not added on top of it (the reconciliation counts escrow once).

## 9. Evidence, assessment and eligibility (the "is it real?" part)
1. On the phone, `src/health/testnet-demo-evidence.ts → submitChallengeActivityForTestnetReview` reads Steps records for the campaign dates, drops anything before joining, picks **one** source (`src/domain/evidence.ts → selectSingleSourceEvidence`: phone sensor first, never mixing sources), leaves out manual/overlapping/midnight-spanning records, then POSTs the records.
2. On the server, `submitTestnetDemoActivity` (walk-service ~line 323): checks the participation, join time, time window, nonce (one-use), implausible speed (over [ACTIVITY TOTAL REDACTED]/min is refused), duplicates against the record registry, and stores a hashed evidence row with status `pending`.
3. `assessTestnetDemoEvidence` builds what the sponsor sees: **hard rule checks** (cannot be overridden), **risk indicators** (patterns like a high rate or all steps in one hour; they are not proof), history, peer comparison and now `impact` (what approval changes).
4. `reviewTestnetDemoActivity`: the sponsor approves (needs a note, and acknowledgement of flagged items), rejects (needs a reason) or asks for more. Self-review is blocked. After 72 hours an authorised administrator can resolve it (escalation).
5. `rewardEligibility` and `activityStepsForChallenge`: only **approved** evidence counts as reward steps. Approved days are summed per day; a record can never be counted twice.
* Be ready to say: this is **testnet human review**, not production verification. Walk does not claim cryptographic proof of walking.

## 10. Double-entry accounting, wallet and escrow
* `wallet.mjs → post()` writes a transaction with ledger lines that must sum to zero (`wallet_ledger`). Accounts: `user:<id>:available`, `user:<id>:withdrawing`, `campaign:<id>:escrow`, and the counter-account `external:fiber` (the outside world).
* Balances are sums of lines, never a stored number to overwrite. Idempotency keys stop a request from posting twice.
* Money lifecycle: deposit (external → available) → fund campaign (available → escrow, `fundCampaignFromWallet`) → claim to wallet (escrow → available, `claimMilestones`/`claimToWallet`) → withdraw (available → withdrawing → external) or direct payout (escrow → external).
* `reconcile()` compares obligations (available + withdrawing + escrow) with what Node B holds. `assertSafe()` pauses all money movement if the ledger is off, an account is negative, or Node B holds less than is owed.

## 11. Fiber: nodes, channels, liquidity, invoices
* A Fiber channel is a two-party balance split. **Local** balance = what you can send; **remote** = what you can receive (inbound). Node B's local 33.225 CKB is all Walk can ever pay out now; remote 365.775 CKB is how much it can receive (deposits are limited by inbound, payouts by local).
* An invoice is a request for exactly one amount with a payment hash. The payer sends; the receiver reveals a secret (preimage) so both sides can settle. "Paid" on the receiver and "Success" on the sender are the two confirmations.
* `backend/src/fiber-client.mjs` wraps the node's JSON-RPC (`new_invoice`, `parse_invoice`, `send_payment`, `get_payment`, `list_channels`). Everything money-moving goes through it.
* Two funding models: **deposit** (`createDeposit`: Walk creates an invoice on Node B, the user's wallet pays it, `checkDeposit`/`reconcilePendingDeposits` credit the ledger) and the legacy **direct campaign funding invoice**.

## 12. Direct reward payouts and withdrawals
* Direct reward (`createRewardClaim`, walk-service): validates eligibility and the invoice (testnet, exact amount, not Walk's own), writes the claim row, **sets `send_attempted` before calling Fiber**, sends, then only ever looks the result up. `processQueuedClaims` finishes unknowns.
* Withdrawal (`requestWithdrawal`/`processWithdrawal`, wallet.mjs): reserve first (available → withdrawing), send once, release only on a definite failure. A timeout never triggers a second send.
* The friendly states Preparing, Sending, Confirming, Completed, Failed come from `payment-state.mjs`; "uncertain" is shown only after 180 s of silence.
* Evidence of all of this working: `DIRECT_PAYOUT_EVIDENCE.md`.

## 13. Faucet
* `faucet.mjs`: pays invoices **opened from inside Walk** (an ownership ticket from `mintTicket`/`verifyTicket`), within per-user and daily caps and a rate limit; a repeated request for the same invoice is idempotent. Payer is Node A. It exists only because testnet CKB must come from somewhere.

## 14. Reconciliation and recovery
* `RECONCILIATION_REPORT.md` explains the 2.0 CKB difference (platform-owned liquidity from two early tests). `tools/admin-e2e/reconcile-trace.mjs` re-derives it from the nodes.
* `backend/restart-api.ps1` (safe restart: preflight, snapshot, stop, start, health), hourly backups in `backend/runtime/backups`, `recovery-status.ps1`.

## 15. Security limitations (say them first)
Custodial testnet wallet (Walk holds keys and balances); human review, not proof of movement; one laptop is the server; admin loopback only; no email recovery; testnet only; no third-party audit.

## 16. Path to non-custodial wallets
Users hold their own Fiber node/wallet and only claim directly to invoices; Walk stops holding balances (the milestone direct payout plan, `MILESTONE_DIRECT_PAYOUT_ASSESSMENT.md`, is the first step). Needs: a good embedded or companion wallet, inbound liquidity (hosted LSP) and a verification service that does not depend on one reviewer.

---
## Questions judges may ask, with the honest shape of the answer
1. **Which part is really on Fiber?** Deposits, withdrawals and direct reward claims are real Fiber payments between our two nodes. Campaign escrow and wallet credits are an internal ledger. Show the payment hash.
2. **Is Node A a real user?** No, it is a second node we run. It shows the flow works with any Fiber invoice, not independence.
3. **How do you stop cheating?** One source, no manual or overlapping records, speed limits, one install per account per challenge, no record reused, sponsor review, risk indicators. We do not claim proof of walking; a faked phone can fool it.
4. **What if the sponsor never reviews?** 72 hours, then an administrator can resolve it; the participant sees the deadline.
5. **What if a payment times out?** It stays reserved, is looked up, never re-sent; failures release reservations; the ledger must sum to zero.
6. **Where could money be lost?** A bug in the claim or reservation code, the laptop dying mid-payment (recovered by lookup), or Node B running out of local liquidity (payouts pause).
7. **Why would people use it without rewards?** Streaks, goals, sharing, friends and communities work with no reward; rewards are an add-on for sponsors. We have no independent retention data yet.
8. **Who pays?** Sponsors (gyms, clubs, employers, brands) fund campaigns; Walk could take a small fee. Not implemented.
9. **Why Fiber?** Tiny, instant payments to many people with near-zero fees; per-milestone rewards are micropayments.
10. **Why not a hosted LSP?** None is shared in this hackathon; we run our own nodes. Future: an LSP for inbound liquidity.
11. **What is the weakest part?** One laptop as the server; custodial wallet; human review.
12. **What would you build next?** Direct milestone payouts, non-custodial claim, more independent verification, hosting.
13. **How is your code tested?** 148 backend tests (mock Fiber), domain tests, type-check and lint; genuine payments checked on the nodes.
14. **How much AI wrote?** Be straightforward: AI wrote much of the code; you reviewed it with this guide, and tests and payment evidence back it.

## Suggested study order (about one focused day)
1. Run the backend tests and read `open-access.test.mjs` top to bottom: it is the story of the system. 2. Read `wallet.mjs` `post`, `reconcile`, `requestWithdrawal`. 3. Read `submitTestnetDemoActivity` and `assessTestnetDemoEvidence`. 4. Read `campaign-rules.mjs`. 5. Walk the app: join, submit, claim. 6. Re-read this guide's questions aloud without looking.
