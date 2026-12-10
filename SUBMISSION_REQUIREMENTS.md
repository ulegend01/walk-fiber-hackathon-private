# Official requirements mapped to Walk (read directly from the announcement on 2026-12-10)

Source: https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371

**Dates (UTC):** registration opened 27 Nov; hackathon 4-18 Dec; submissions close **Fri 18 Dec 2026 23:59 UTC**; no extensions; late additions may be ineligible. A CKBoost "project details" quest (users, problem, business viability, market research, user validation, go-to-market, Fiber use) is open now; the final-deliverables quest opens in the last week. Submission and registration go through CKBoost; support is the Build on CKB Telegram group.

**Judging (nine criteria, no weights published):** functional completeness; user flow and experience; relevance to Fiber and CKB; technical soundness; user friendliness; market viability; documentation quality; practical usefulness; potential for further development.

**Prizes:** 1st $6,500, 2nd $4,000, 3rd $3,000, 4th $2,000, 5th $1,000, five commendations $500, Best Team $1,000. Up to $20 AI-tooling allowance can be claimed.

**Eligibility rules that matter to us**
| Rule | Walk's position | Status |
|---|---|---|
| Only **new** projects are prize-eligible; pre-existing or repurposed projects are not | Walk's history shows it began as a Health Connect lab (repo name health-connect-lab) before the hackathon; whether the organisers count that as new is for the owner to confirm with them before submitting | **OWNER DECISION** |
| **Infrastructure-focused projects are ineligible**; must be a viable user-facing product | Walk is a consumer fitness/social app; Fiber is used for sponsor funding and payouts | Positioned as consumer product; keep demo user-first |
| Show what is fully working and what is mocked or simulated | Fixture app and mock Fiber must never be presented as Fiber settlement; genuine evidence is the earlier testnet funding/payout/withdraw records | Disclose in README, video, summary |
| No shared public LSP: run your own Fiber service | Node A/B run locally today; hosting is the laptop | Hosting decision pending |
| Code privately available to judges (open source not required) | Repository private; secrets scan clean | Prepare read access |
| Functional demo required; hosted interface publicly reachable plus video | Hosted at the Tailscale funnel URL (laptop-dependent); video not recorded | **Gap: stable hosting, video** |
| README written by the team, tested from a fresh checkout | README exists; not yet tested from a clean clone | **Todo** |
| Unedited AI content scores poorly; teams must be able to explain their code | Owner should read and edit all narrative documents in their own voice | **Owner action** |
| Paying or returning users are stronger evidence than incentive-driven activity | No independent users yet; none claimed | **Gap: real testers** |

**Required deliverables vs our files**
| Deliverable | Where | State |
|---|---|---|
| Project summary | SUBMISSION_DRAFT.md | draft |
| Target audience, market research, product-market fit, acquisition | MARKET_RESEARCH.md, SUBMISSION_DRAFT.md | research is desk research; no user validation yet |
| Team name and members | - | **Owner** |
| Hosted interface | https://[HOSTNAME REDACTED] | works while the laptop is on |
| Video demonstration | - | not recorded; narrative outline needed (below) |
| Technical breakdown incl. Fiber use | README.md, STEP_OWNERSHIP.md, WALK_FULL_PRODUCT_AUDIT.md | exists, needs consolidating |
| Roadmap and go-to-market | SUBMISSION_DRAFT.md | draft |
| AI allowance claim | - | **Owner** (CKBoost) |
| Interview questions for users/organisers | INTERVIEW_QUESTIONS.md | prepared, no interviews held |

**Demo video outline (about 4 minutes, honest labelling):** 1) problem and audience (30 s); 2) ordinary use with no wallet: steps from Health Connect, goal, streak, friends, community, challenge (75 s); 3) sponsor creates a campaign, reserved places and milestones, funding via Fiber (60 s, real testnet records from the earlier demonstration, labelled); 4) participant joins, walks, evidence reviewed, claims, wallet, withdrawal (60 s); 5) limits: testnet only, custodial demo wallet for approved accounts, mock fixtures are not Fiber (30 s).
