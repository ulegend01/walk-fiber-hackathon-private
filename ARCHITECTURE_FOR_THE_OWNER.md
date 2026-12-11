# Walk: the architecture in plain words, and how to defend it

Draft for the owner to read, check against the code and rewrite in your own voice. File names point to where each claim lives. Where I could not confirm something from code, it is marked **check**.

## 1. How Health Connect supplies activity
The phone app reads step records from Android Health Connect with read-only permission (`src/health/activity.ts`, `react-native-health-connect`). It keeps one step source, drops manual, overlapping or midnight-spanning entries (`src/domain/evidence.ts`, `EVIDENCE_POLICY.md`) and shows your own history locally. Personal history stays in the phone's database unless you choose to share it. For a campaign, the app sends the qualifying records as evidence with a one-time request code and a device binding.
**Limit:** Health Connect data can be produced by other apps or a modified phone. Walk does not claim it proves physical movement; device binding limits one install to one account per campaign, nothing more.

## 2. Accounts and device ownership
Accounts are username + password with server sessions; the phone stores a session token in secure storage. Each campaign records which device (hashed install) joined for which account (`testnet_demo_device_bindings`), so the same install cannot take part as two people. Wallet and campaign access are policy-controlled by the operator in Walk Admin (currently open to every account for the wallet; campaigns and rewards for wallet users). **Check** the exact current policy in Walk Admin before stating it.

## 3. How campaign rewards are calculated and reserved
A campaign has either a fixed reward or **milestones** (steps → reward; cumulative = every milestone pays, highest-only = one pays). The **reward pool** shown to people is places × maximum per person (`rewardPool` in `campaign-lifecycle.mjs`). The sponsor funds a budget at or above the pool; the part above the pool is "unallocated" and returns to the sponsor on close. When a participant joins, their maximum is reserved from the campaign escrow (`allocation_mode reserved-at-join`), so a place is guaranteed and a campaign can never promise more than it holds. Claims pay once per milestone per person (`claimMilestones` in `wallet.mjs`). After the end and claim deadline the sponsor closes the campaign and unclaimed reservations return to their wallet (`closeCampaign`). Edits after funding follow protection rules so participants are never disadvantaged (`campaign-management.mjs`).

## 4. How activity is reviewed
Under the current testnet policy a **human reviewer** (the sponsor or a named reviewer) looks at the submitted evidence in the app and approves or rejects it. Approving requires ticking a box that says they compared the records with the participant’s Health Connect history on the participant’s device, which means the reviewer has to sit with the participant or otherwise see that phone. The server only checks that the box was ticked, it cannot verify that the comparison happened (see `EVIDENCE_AUDIT.md`); hard checks (duplicates, replay, implausible rates, overlap with other accounts) cannot be overridden and every action is audited (`EVIDENCE_POLICY.md`). Approved evidence is what counts toward a claim (`activityStepsForChallenge`). Automated device attestation exists in the design but is locked off. **Say plainly:** this is a controlled testnet review process, not proof of movement.

## 5. Fiber funding and withdrawal
Walk operates two Fiber nodes on CKB testnet (both run 0.11.0-rc2) joined by one channel. Node B is Walk's backing node. **Funding:** a deposit creates a Fiber invoice on Node B; when Node B reports it paid, Walk credits the user's wallet once (`wallet.mjs` `checkDeposit`). A campaign can also be funded by paying its own invoice. **Withdrawal:** the user supplies a Fiber invoice; funds are reserved first, the payment is sent from Node B, and a payment whose outcome is uncertain is only ever looked up, never re-sent (`finishWithdrawal`). Reward claims can also pay an external invoice directly over Fiber.

## 6. Internal wallet transfers versus real Fiber payments
Inside Walk, wallet balances, campaign escrow and challenge credits are **ledger entries** in SQLite: every transaction's entries sum to zero and a balance is the sum of immutable entries. An internal credit never carries a Fiber payment hash. Only deposits, withdrawals, external funding, external payouts and the faucet are Fiber payments, and they have payment hashes. The app and documents must never call an internal credit a Fiber payment.

## 7. The faucet
The faucet pays a user's **deposit invoice** from Fiber Node A across the A–B channel, so Node A's balance goes down and Node B's (Walk's) goes up, and the user's wallet is credited when the deposit invoice reads as paid. Limits: per-request, per-day, per-user total, an overall budget, a reserve, and a request needs an ownership ticket created inside the signed-in Walk app (`faucet.mjs`, `FAUCET_OPERATIONS.md`). Duplicate requests for the same invoice return the original outcome and never pay twice. Testnet only.

## 8. Where funds are held
All user and campaign balances are held by **Walk**, as testnet CKB in the channel on Walk's Node B, with the ledger recording who is owed what. Walk holds the keys. The wallet is custodial (`CUSTODY_DISCLOSURE`). Safety checks stop money movement if the ledger is unbalanced or the node does not hold the liabilities (`assertSafe`).

## 9. Honest limitations
Custodial and centralised: one operator, one machine on a home connection, one Fiber channel. Reviews are manual. Activity cannot be proven genuine. Testnet tokens have no value. No independent external Fiber node has paid or been paid. The service runs on the developer's computer, so it can be offline. Walk Admin is loopback-only.

# Likely judge questions
**Why Fiber and not a normal payment API?** Small, frequent, near-instant payments with no per-payment on-chain cost: reward amounts are cents. Fiber is the rail; the product is the walking challenge.
**Is this really on Fiber?** Deposits, withdrawals, funding, payouts and the faucet are real Fiber payments between our own nodes on testnet (see FIBER_TESTNET_PAYMENT_PROOF.md). Internal wallet moves are ledger entries and are labelled so. We have not shown an independent external node.
**Who holds the money?** Walk (custodial) — a deliberate testnet simplification. Roadmap: users hold their own channels via a hosted LSP; not built, not claimed.
**How do you stop cheating?** Device binding, replay and duplicate checks, plausibility limits, human review. We cannot detect a spoofed Health Connect source. That is why rewards are small, reviewed and testnet.
**Who is the customer and who pays?** Sponsors and organisers (clubs, workplaces, local businesses) fund challenges; hypotheses for revenue are campaign fees and organisation subscriptions, not validated (`PRODUCT_VALIDATION_PLAN.md`).
**Do people want it without free tokens?** Unknown. Streaks, groups and shareable cards must carry retention; we will measure week-2 return for people who never received a reward.
**How many users?** Report exactly: no confirmed independent testers yet. Owner devices, owner feedback and fixture accounts are not counted.
**Is it new for this hackathon?** First commit 2 Dec 2026; confirm eligibility with organisers.
**What was AI-generated?** Much of the code and documents were produced with an AI assistant and reviewed by the owner; disclose in the submission.
**What if the node or your PC is down?** The app still shows local history; wallet and campaigns need the server. Backups run hourly; a restore was tested in isolation; hosting plan in `HOSTING_OPTIONS.md`.
**How does a campaign avoid overspending?** Funds are escrowed first and each place's maximum reserved at join, so claims cannot exceed what is held; unclaimed reservations return on close.
