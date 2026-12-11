# Hackathon guidance and how Walk meets it

Sources, honestly stated:
* **Read in full (via a page-reading helper, 11 Dec):** the official announcement and 5 Dec update on Nervos Talk, `talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371`.
* **Supplied by the owner from Neon CKB Community's 5 Dec email** (the email itself is not in the repo): the recommendations in the second table.
* **Not readable by me:** the CKBoost campaign page (it is a JavaScript shell that shows only "Loading") and the four registration-week videos (only their titles were readable, no transcript). I have **not** watched them. The forum post contains organiser-written summaries of the talks; those summaries are what the second table draws on, not the videos.

## Hard facts (from the announcement)
| Item | What it says | Walk |
|---|---|---|
| Deadline | Submissions close Fri 18 Dec 2026 23:59 UTC. No extensions. | Our plan: feature freeze 15 Dec, submit 17 Dec. |
| Channel | Submit through CKBoost (registration required). A "final quest" for deliverables opens in the last week. | **Owner action:** register, watch for the final quest. |
| Eligible | New projects. "Infrastructure-focused projects are not eligible." | Walk is a consumer fitness app; admin, faucet and payment pieces are supporting systems and must be presented that way. |
| Deliverables | Summary; target audience, market research, product-market fit, user-acquisition strategy; team; **hosted product interface**; **video demo**; technical breakdown incl. how Fiber is used; roadmap and go-to-market; AI allowance claim. | See checklist below. |
| Functional demo | "Written proposals alone will not qualify." Say what is fully working and what is mocked. | `WALK_CURRENT_STATE.md` separates genuine, mocked and unverified. |
| Code | May stay closed but must be made privately available to judges. | **Owner action:** decide how to give judges repository access (not done; nothing uploaded). |
| LSP | No shared public LSP. Run the Fiber service yourself, locally or on a public server. | We run two Fiber nodes ourselves (`ARCHITECTURE_FOR_THE_OWNER.md`). |
| Video | Should show Fiber-connected functionality even if the hosted interface cannot. | Plan: record the direct payout demo (`DIRECT_PAYOUT_EVIDENCE.md`). |
| README | What it does, how it uses Fiber, requirements, exact steps to run, configuration, known limits; run it from a fresh checkout. | Fresh-checkout test: see `REPRODUCIBILITY.md`. |
| AI | Up to $20 tooling allowance. Unedited AI content "is easy to spot"; do not submit unreviewed AI README or code you cannot explain. | `FOUNDER_LEARNING_GUIDE.md`; **owner must read and edit the README and submission text in their own words.** |
| Judging | Functional completeness; user flow and experience; relevance to Fiber/CKB; technical soundness; user friendliness; market viability; documentation; practical usefulness; potential for development. | Priorities below. |

## Organiser recommendations (from the owner's copy of Neon's email) and our evidence
| Recommendation | Evidence we have | Gap |
|---|---|---|
| Start from a real, frequent problem; know the market; talk to customers | Problem and market in `WALK_STORY_AND_BUSINESS.md` | **No customer interviews yet.** We must not invent any. Owner: speak to real potential sponsors (gyms, running clubs, employers' wellness leads) and write down what they say. |
| Clear value proposition; acquisition, onboarding, retention | Campaign link → install → return flow built; onboarding audited | No independent users yet; retention without rewards unproven. |
| Evidence that users return without rewards | Personal streaks, goals, sharing, communities work without any reward | Only the owner's own use so far; no independent data. |
| Plausible revenue model; market size, competition, security and operational risk | Business doc; security limits in `EVIDENCE_AUDIT.md` | Market size is estimated, not measured. |
| Complementary team skills | — | Single founder. State this honestly; do not claim a team. |
| Focused product; simple, maintainable code; elegant UI | Consumer app is the product; ledger, review and Fiber code are small modules with tests (148 backend tests) | Some screens are dense; audit continues. |
| Understand every AI-generated change | `FOUNDER_LEARNING_GUIDE.md` | The owner must actually study it. |
| Identify mocked/incomplete parts | `WALK_CURRENT_STATE.md`, `README.md` | Keep consistent. |
| Locally runnable demo; test journeys and failure cases; README from a fresh checkout | Isolated mock stack and test suites | Fresh-checkout run documented in `REPRODUCIBILITY.md`. |
| Concise, accurate, human-edited submission | Drafts exist | Owner edit pass needed. |
| Hosted Fiber LSP exists, but no shared public LSP | We run our own nodes | A hosted LSP is **not used**; do not claim it. |

## Submission checklist (what is ready)
* Hosted interface: public landing, campaign pages and download served over a tunnel from the owner's laptop. **Single point of failure; contingency in `REPRODUCIBILITY.md`.**
* Video: not recorded. **Owner action.**
* Genuine Fiber evidence: direct reward payout, deposits, withdrawal (hashes in `BUDGET_ROUND_1_REPORT.md`).
* Mocked or internal, clearly labelled: wallet credits and campaign escrow are an internal ledger, not Fiber payments; verification is testnet human review, not proof of walking.
* Not claimed: independent users, mainnet, a team, customer interviews, non-custodial wallets, hosted LSP.
