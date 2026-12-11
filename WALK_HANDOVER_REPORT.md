# Walk handover report (interim, 2026-12-11)

[PERSONAL ACTIVITY DETAILS REMOVED]

## 1. Release and APK
- Public download: still **Alpha 2** (1.4.0, versionCode 10). SHA-256 `7f9223e5…7664`. Kept for rollback.
- **1.4.2 (versionCode 12)** built and installed in place on the owner's 13T; **not published** (see `RELEASE_1.4.2.md` for hashes and the publication checklist).
- Owner approval is needed to replace the public file (standing rule: no unvalidated update).

## 2. Live configuration (read from the live database)
- Faucet: enabled, not paused, budget 200 CKB, 50 per request, 50 per person per day, no lifetime cap, reserve 100 CKB, no cooldown. Set through an audited host command (`admin-host-config.mjs`, recorded as actor "host-cli") because the owner's authenticator session is not available to the assistant.
- Default access policy: wallet = everyone; sponsoring = any wallet user; reward participation = any wallet user; new sponsor cap = none (sponsors must fund with genuine testnet CKB). Restrictions on single accounts still win.
- Ownership proof for the faucet: **not yet enforced** (see 8).

## 3. Faucet use, liquidity, reconciliation (verified live)
- Two faucet payments so far: 1 CKB (2026-12-11 00:11 UTC, pasted invoice) and 2 CKB (02:01 UTC, via the Candidate 13 app with an ownership ticket). Both settled once; spent 3 CKB of 200.
- Nodes: A local 395 / remote 4 (before these payments); B local 4 / remote 395. Usable above reserve about 292 CKB.
- Ledger: sums to zero; external:fiber = minus 4 CKB equals user balances 4 CKB.
- Full lifecycle for the 02:01 deposit: invoice 02:01:48, faucet request accepted 02:01:55, Fiber payment settled 02:01:57, Walk saw the invoice Paid and credited 02:01:59 (11 s), history and receipt present, faucet spend recorded.
- **Why a deposit looked "pending" in a test:** my browser test matched the word "sent" before the payment finished; Walk itself credited correctly. Real finding: credits only happened when the owner reopened the deposit. **Fixed:** the API now reconciles every pending deposit and pending campaign-funding invoice every 20 s (tests in `open-access.test.mjs`; deployed live).
- Existing "pending" rows: two. One 10 CKB request is genuinely unpaid (invoice Open on the node). One 1 CKB request is Expired on the node and will be marked expired by the reconciler. No paid invoice is stuck. No balance was credited by hand.
- A pending 5 CKB deposit request was created during my phone navigation at 02:02 UTC (tapping Deposit creates one). It is unpaid and expires in 24 h; harmless.
- Campaign funding invoices: both live campaigns show Paid on the node and are confirmed. The same background reconciler now covers future ones.
- Low-liquidity alerts added (`faucet_liquidity`, `walk_receiving_capacity`) and `FAUCET_OPERATIONS.md` gives the replenishment procedure.

## 4. Ordinary-user permissions and remaining legacy restrictions
- Verified by tests with ordinary accounts and no hand-granted roles: register, wallet, sponsor, create and fund a fixed-reward and a milestone campaign, join, reward reservation (capacity enforced), evidence submission, sponsor review, claim to wallet, milestone claim, ledger balanced.
- Fixed: one legacy check refused any account whose role was "sponsor" from taking part; legacy allowlisted campaigns now also admit ordinary participants through the default policy.
- Still in force, intentionally: a person cannot approve their own evidence; a sponsor cannot take part in their own campaign; evidence needs sponsor approval; claims have deadlines; refunds only after the end and the claim deadline; withdrawals need a Fiber invoice.
- Legacy policy file (max 5 participants, 2 reviewers, 5 campaigns) now only adds to the default policy for the listed campaigns; it no longer limits anyone.

## 5. Admin
Verified: 24 browser journeys including every user, campaign and transaction detail page. Metrics are period-correct with coverage notes; seven account groups; cohort filter; exact chart values. The "Something went wrong" screenshot was **not reproduced**; the likely cause is a request interrupted while the test server restarted; the tests were made stricter.

## 6. Consumer application audit: **incomplete**
- Verified on the 13T: upgrade preserves data; Home renders; wallet shows balance, transactions with plain labels; pending deposit screen shows original amount, expiry, invoice, Copy, Share, Check payment status, faucet button, Remove; no crash in Walk's log; the owner's own deposit and faucet journey worked.
- Fix found by reading the Sponsor screen: no way to return unused funds. Added a close-and-return button (built into the installed 1.4.2; not exercised on the phone).
- **Not done:** the full visual audit (light/dark, every listed screen), keyboard, offline, permission revocation. A floating Chrome window of the owner appeared in my first screenshot; I deleted that image and switched to reading only Walk's own accessibility nodes, guarded to act only when Walk has focus.

## 7. Multi-user campaign test: **prepared, not run**
`CAMPAIGN_TEST_PLAN.md` defines a [ACTIVITY GOAL VALUE REDACTED] fixed-reward campaign (4 places, 0.1 CKB) and a milestone ladder (100/200/[ACTIVITY TOTAL REDACTED], 0.02/0.03/0.05 CKB, 4 places). Both fit the owner's wallet (now 3 CKB). Creating and funding them moves funds, so it waits for the owner. No participants, activity or payments have been fabricated. Existing campaigns untouched.

## 8. Faucet ownership
Tickets (HMAC, 30 min, bound to account and invoice) are minted by the app and verified by the faucet. Enforcement is a switch; turning it on today would lock out Alpha 2 users who have no ticket, so it waits for publication of 1.4.2. The refusal message now tells people to open the faucet from Walk or update. Verified in a real browser: a stranger holding someone else's invoice is refused; the owner of the invoice is paid. Verified on Android: the app-opened request on 2026-12-11 02:01 was recorded as via=app.

## 9. Availability
Reviewed in `AVAILABILITY.md`: API, Fiber supervisors and Tailscale recover after crashes; after a Windows restart nothing recovers until sign-in. During this session the API restarted once on its own (cause unknown) and was back within a minute. Daily database backups (14 kept) added. No reboot, purchase or system change made.

## 10. Hackathon material
`JUDGE_GUIDE.md` (genuine vs internal vs mock vs planned), `TESTER_MESSAGE.md` (forwardable message, matches real button names), `CAMPAIGN_TEST_PLAN.md`, plus existing submission, architecture, Fiber, evidence and market documents (not yet refreshed for 1.4.2). No independent tester has used Walk yet; no adoption figure is claimed.

## 11. Automated tests
Backend 125/125 pass; admin browser journeys 24/24; faucet browser journeys 11/11 (mock Fiber, isolated, nothing real moved); TypeScript clean.

## 12. Limitations
Debug signing certificate; one Windows computer hosts everything; reward evidence is human review, not proof of walking; withdrawals need a Fiber invoice that ordinary testers rarely have; the public URL works only while the computer is on.

## 13. Git checkpoints
See `git log` on `feature/walk-1.4-product`; history not rewritten.
