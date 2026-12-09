# Walk: submission draft (starting point; rewrite in your own voice before submitting)

The hackathon rules say unedited AI text scores poorly and you must be able to explain your work. Treat this as a fact sheet. Nothing below claims users, traction or partnerships we do not have.

## 1. Project summary
Walk is an Android fitness app built on Health Connect: daily steps, goals, streaks, records and achievements, plus friends, communities and organiser-run challenges that work with no crypto knowledge. For sponsored challenges, a sponsor funds a prize pool with a Fiber payment; verified walkers earn rewards into a Walk Wallet and can withdraw over Fiber. The problem: organisers of walking and wellness challenges run them on spreadsheets and chat groups, and paying small rewards to many people is slow and costly.

## 2. Target audience
Primary (to validate, not proven): organisers of university societies, walking clubs, workplace wellness and charity walks. Secondary: their participants. Sponsors are optional; free challenges are the retention core.

## 3. Market research and competitors
See `MARKET_RESEARCH.md` (sourced first pass) and `INTERVIEW_QUESTIONS.md` (questions for real organisers; unanswered). StepBet, Pacer and Sweatcoin compared there. No market size is claimed because no sourced figures have been gathered yet.

## 4. User acquisition and go-to-market
Start with one or two organisers (a campus society or walking group) running a free challenge, then offer an optional sponsored prize. Channels: organisers' own groups, direct outreach, word of mouth inside communities. Business model hypothesis (unvalidated): organisation plans or per-campaign administration, not a token and not user stakes.

## 5. Architecture and Fiber usage
Android app (Expo/React Native) reads Health Connect. Node 22 API with SQLite holds accounts, communities, challenges and a double-entry wallet ledger in exact integer shannons. Two Fiber testnet nodes run by us (no shared public LSP): Node B backs Walk; Node A plays an external wallet.
- Genuine Fiber payments: sponsor funding of a campaign, deposits, external payouts, withdrawals.
- Internal accounting (not Fiber): reward and milestone credits to the Walk Wallet.
- Payment proof: `FIBER_TESTNET_PAYMENT_PROOF.md`. Design: `FIBER_INTEGRATION.md`, `WALLET_ARCHITECTURE.md`.

## 6. Campaign distribution architecture
Guaranteed places reserved at join: joining reserves a participant's maximum entitlement, joining closes when places are full, and nobody can take another's reward by claiming faster. Milestones are cumulative or highest-only; budget need is computed in exact integers. Entitlement, reserved, claimed and released amounts are tracked per participant; a close step releases unclaimed reservations after the claim deadline. Older campaigns keep first-valid-claim behaviour and are labelled so. Ranked, first-finisher and team rewards are planned, not built.

## 7. Demo video outline (about 3 minutes)
1. Problem in one sentence. 2. Free challenge with a friend, no wallet. 3. Sponsor builds a campaign (four steps, exact maximum liability). 4. Funding invoice paid over Fiber. 5. Walker joins, place reserved. 6. Activity reviewed, milestone claimed. 7. Withdrawal over Fiber, ledger reconciliation. 8. State plainly what is testnet, custodial and human-reviewed.

## 8. Roadmap
Real activity attestation, non-custodial wallet, ranked and team rewards, hosted always-on deployment, organiser tools, independent user trials.

## 9. Security and custody disclosures
Custodial testnet wallet for allow-listed accounts only; debug-signed alpha APK; laptop hosting; human-reviewed activity evidence on testnet; production activity verification fails closed. No keys, health records or live database are included in the judge package.

## 10. Judge access plan (owner decision)
Options: private repository with invited judges, or a clean zip. Nothing has been uploaded.
