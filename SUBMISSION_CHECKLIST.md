# Fiber Network Product Hackathon: submission checklist

Source: the organiser's announcement and the post-#10 advisory summaries on Nervos Talk (read 2026-12-10, via a fetch of the pages; the CKBoost campaign pages, the Telegram group and the registration-week videos were **not** read). Dates are UTC. Status words: **Done**, **Draft** (exists, needs review/polish), **Todo**, **Owner** (only you can do it), **Unconfirmed**.

## Rules that decide eligibility
| Rule | Status |
|---|---|
| Deadline: **Fri 18 Dec 2026, 23:59 UTC**, no extensions; late additions may be ineligible | Our internal freeze is 15 Dec, submission target 17 Dec |
| Only **new** projects are prize-eligible | **Owner to confirm** Walk qualifies (it was built for this event; any earlier public history should be disclosed) |
| Must be a viable **user-facing product**, not infrastructure | Walk is a consumer fitness/social app |
| All submissions go through **CKBoost**; registration there is required | **Owner**: register and keep the confirmation email. Campaign link is in the announcement; the quest pages were not read, so exact field names are **Unconfirmed** |
| Quests need CKB testnet tokens (faucet.nervos.org) | **Owner** |
| Functional demo required; say what is fully working and what is mocked/simulated | **Draft** (see "Honest scope" below) |
| Code may stay private but must be made available to judges | **Owner decision**: private repository + invite judges, or a zip. I have not uploaded anything |
| AI tools allowed; up to $20 AI-tooling allowance may be claimed; unedited AI text scores poorly; participants must be able to explain their code | **Owner**: write the summary and pitch in your own voice from our drafts; claim the allowance if it applies |
| No shared public LSP; teams run their own Fiber service | Matches our setup (own Node A and Node B) |

## Deliverables
| Deliverable | Status | File / action |
|---|---|---|
| Project summary | Draft | `SUBMISSION_DRAFT.md` §1 |
| Target audience | Draft | `SUBMISSION_DRAFT.md` §2 |
| Market research | Partial: first pass; **no user validation yet** | `MARKET_RESEARCH.md`, `INTERVIEW_QUESTIONS.md` |
| Product-market fit | Todo: needs real tester and organiser evidence | depends on testers |
| User acquisition strategy | Draft | `SUBMISSION_DRAFT.md` §4 |
| Team name and members | **Owner** | |
| Hosted product interface | Done (public web page and APK download; Fiber features restricted) | https://[HOSTNAME REDACTED] |
| Video demonstration | Todo (outline drafted) | `SUBMISSION_DRAFT.md` §7 |
| Technical breakdown incl. Fiber usage | Draft | `SUBMISSION_DRAFT.md` §5 |
| Future roadmap | Draft | `SUBMISSION_DRAFT.md` §8 |
| Go-to-market strategy | Draft | `SUBMISSION_DRAFT.md` §4 |
| AI allowance claim | **Owner** | |
| README: what it does, how it uses Fiber, requirements, exact run steps, config examples, known limitations; steps tested from a fresh checkout | Todo | to be written and tested from a clean clone |

## Judging criteria and where we stand (no weights were published)
Functional completeness · User flow and experience · Relevance to Fiber/CKB · Technical soundness · User friendliness · Market viability · Documentation quality · Practical usefulness · Potential for further development.
Our strongest evidence: genuine external Fiber funding of a campaign, real activity review, reward credited, genuine Fiber withdrawal, reconciled ledger. Our weakest: no independent users yet, custodial testnet wallet, laptop hosting.

## Advice from the organisers' business sessions, applied
- Start from a real, frequent problem and talk to customers; returning users beat incentive-driven activity. **We have no independent users yet; start now.**
- Size the market in three steps (total, serviceable, realistic share). **Todo**, must use sourced figures only.
- Value proposition in user outcomes, not technology; know unit economics. **Draft**.
- Red flags to avoid: token-first model (we have no token), unclear ownership, solution without a problem.
- Demo end to end, identify mocked parts, keep one clear problem and core flow.

## Honest scope statement for the submission
Fully working (testnet, controlled accounts): sponsor funding via external Fiber payment, activity review, claim into Walk Wallet, Fiber withdrawal, ledger reconciliation. Internal wallet credits and milestone credits are **accounting entries, not Fiber payments**. Mocked/simulated: multi-participant financial scenarios run on mock Fiber in automated tests. Not production: debug-signed APK, custodial testnet wallet, laptop hosting, human-reviewed activity evidence.
