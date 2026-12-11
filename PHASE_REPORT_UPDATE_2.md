# Walk — report update 2 (2026-12-11, after the owner's own test of 1.4.3)

[PERSONAL ACTIVITY DETAILS REMOVED]
Not counted as independent adoption: the owner's account, his feedback, his Gentle walk station campaign.

## Release
[PERSONAL ACTIVITY DETAILS REMOVED]

## 1 and 4. The owner's real deposit and campaign funding (LIVE)
- **Gentle walk station** (`chl_f79d09b8…`, organizer [ACCOUNT IDENTIFIER REDACTED]): funding invoice exactly 5.325 CKB (532,500,000 shannons). Node B invoice status **Paid**, invoice amount matches (0x1fbd4e20). Node A payment status **Success**, fee 0.
- **Payment origin: the Walk testnet faucet (our node A), not an independent wallet.** The faucet table has a settled `campaign_funding` request (via=app, 08:30:33 to 08:30:35 UTC) with the same payment hash. It is genuine Fiber settlement, from a Walk-operated node. The in-app receipt wording said "external wallet"; it now says "from the Walk testnet faucet".
- Ledger: exactly one funding entry (external:fiber −5.325, campaign escrow +5.325); no duplicate credit. Escrow now 5.325 CKB.
- Configuration: 4 milestones (500/1000/2500/[ACTIVITY TOTAL REDACTED] → 0.1/0.2/0.3/1.0 CKB, cumulative), maximum per person 1.6 CKB, 3 places, maximum liability 4.8 CKB, unallocated 0.525 CKB, refundable now 5.325 CKB (nobody joined), claim deadline 25 Dec, starts 12 Dec, ends 18 Dec.
- Whole ledger sums to **zero**. Faucet total so far: 7 settled requests, 27.325 CKB, all for the owner's account.

## 10. Deposits and ownership enforcement (LIVE)
- Four deposits from the owner's account today were all paid by the faucet **via=app** (valid ownership ticket), with enforcement on: 10 CKB (08:25), 2 CKB (08:34, credited 08:35:54), 2 CKB (08:36, credited 08:38:50), and the campaign funding above. Each was credited once, each has its own invoice and payment hash.
- **There is no unpaid 2 CKB request**: both 2 CKB deposits settled. They are different invoices (`0xa977f1b4…` and `0x43527ef3…`) and are not combined. (An unpaid 5 CKB request from earlier, created when I opened the Deposit screen, was later used and credited at 02:02.) The only open request left is a 10 CKB request for another account ([ACCOUNT IDENTIFIER REDACTED]), created 10 Dec.
- The pasted-invoice refusal you saw is the enforcement working as designed; the page now says so first (item 7).

## 11. Feedback
- Your feedback (id `fdb_d066afe2…`, user [ACCOUNT IDENTIFIER REDACTED], 11 Dec 08:51 UTC, app 1.4.3, screen feedback, category chosen: *bug*): "Great app here honestly. Pls when can we have sharable images of our milestones, our achievements, wins and communities or collective wins…". It is a **feature request**, so I did not treat it as a defect. It is stored, untouched, and still **open** in Walk Admin; I did not change or delete it.
- Recorded as a product suggestion: shareable image cards for milestones, achievements, wins, community wins. Not built before freeze; listed in the roadmap. The picker offers "Something broke" first, which pushed a feature idea into the bug category; admins can reclassify (kind: suggestion).
- Journey AUTO-tested: submit, stored with user and time, admin list shows handle/date/message, ordinary users cannot read it, admin reclassifies and resolves, original kept, audit entry written.

## 2, 3, 5, 6. Funding success, lifecycle, cards, exhausted campaigns (fixed in 1.4.4)
- One lifecycle definition (`campaign-lifecycle.mjs`), used by the API, the app and the public share page: funding (unfunded, awaiting payment, funded) is separate from lifecycle (awaiting payment, starts soon, open, full / reward pool used up, ended with claims open, completed, closed, cancelled). Upcoming campaigns say people can join **from the start date; places cannot be reserved early**. AUTO (6 tests) and DEVICE (Gentle walk station shows STARTS SOON, Walk Together shows REWARD POOL USED UP, Quick Walk shows OPEN).
- Funding success screen: confirmation, name, confirmed amount, reward model, most one person can earn, places open, dates, status; View campaign (primary), Share campaign, Open sponsor dashboard, View payment receipt (DEVICE on the Gentle walk station funding page). "Invite participants" is the share link: invitation codes exist only for free challenges, not sponsored campaigns.
- Cards, detail, share page: "4 milestones · 500–[ACTIVITY TOTAL REDACTED] · Earn up to 1.6 CKB (each milestone pays)"; places left; organizer; real status. Organizers get **Manage campaign** instead of Join; ineligible visitors get the reason instead of a Join button. Join is also refused by the server for full/exhausted/upcoming campaigns. Dashboard cards and the My-challenges tab use the same fields.

## 7 and 8. Faucet authorization and pending recovery
- Decision: no browser sign-in session (it would add a second login surface just before freeze). With ownership protection on, the public page now opens with **Start in Walk**: why, an *Open Walk* button (deep link to Wallet, Deposit) and the download link; the paste box is hidden. Protection, limits, liquidity and reconciliation are unchanged. MOCK browser journey (12/12) and LIVE (`/faucet/api/info` now returns `requiresWalk: true`).
- Pending recovery: reopening a pending deposit or campaign funding shows the same invoice, amount, QR, expiry and status, the faucet button stays available while unpaid and mints a fresh ticket each time; no invoice is regenerated (MOCK journey "a pending invoice reopens with the SAME invoice").

## 9. Deposit success and receipts
- Success shows amount received, updated available balance, date and time, network, View receipt, Back to wallet; technical hash stays in the receipt. Dates use one format ("11 Dec 2026, 10:46"). The wallet refresh is triggered on success. Not exercised on the device with a live payment in this build (no new deposit was made).

## 16. Campaign management (fully server-enforced; AUTO 8 tests, DEVICE read-only)
- Endpoints: manage (what can change and why), amend (preview then apply), cancel; table `campaign_revisions` records who, when, field-by-field before/after, funding movement. Participants see plain-language updates; the organizer sees full history.
- Rules in `RELEASE_1.4.4.md`. Increases in commitment take effect only with the extra funding from the wallet in the same transaction; reductions return only money nobody is owed; joined participants cannot be disadvantaged; a join racing an edit is re-checked inside the transaction; strangers are refused on the server.
- Gentle walk station: the Manage page opens and lists what is editable; "Review changes" with no change answered "Nothing was changed". **Nothing about the campaign or its funds was modified.**
- Not built: cover image, visibility changes, invitation settings, rewards increase after people joined, push notifications (updates show in the app), campaign analytics page beyond counts.

## 12. Consumer audit (additional findings)
- Fixed: developer tools visible to sponsors (now debug builds only); contradictory "pool used up" vs Join; progress card for ladders still shows the first milestone as the goal ("0 / [ACTIVITY TOTAL REDACTED]"), left as is.
- Wording: the activity review is described as sponsor review of Health Connect step records, with checks for manual entries, overlaps and implausible rates. It is not proof of physical movement and the app says that where it matters.
- Not done: light/dark and large-font passes, offline and permission-denial recovery, keyboard overlap on every form (the new Manage form uses the shared keyboard-aware scroll view; not exercised with the keyboard open end to end).

## Tests
Backend 142 (141 + feedback journey) all passing; admin journeys not re-run this turn (24/24 earlier); faucet journeys 12/12 (MOCK); TypeScript clean; lint 0 errors.

## Independent testers
None have joined. Both test campaigns and Gentle walk station have 0 participants. Real people must join, walk, submit activity and claim; nothing was simulated.

## Remaining limitations
Debug signing key; no independent adopters; withdrawal liquidity 11 CKB outbound; Windows tasks start at sign-in; faucet depends on node A's channel (388 CKB); no push notifications; campaign edits after join are deliberately limited.
