# Submission readiness — owner review

Status as of 15 December 2026. “Done” means evidence exists; it does not imply external adoption or production readiness.

| Deliverable | Status | Evidence / next step |
|---|---|---|
| Consumer Android app | Candidate | 1.4.11 build and device result in `RELEASE_CANDIDATE_RECORD.md`; publication remains owner-approved only. |
| Real Health Connect use | Previously demonstrated | Owner confirmed a successful 1.4.11 Health Connect refresh, existing sign-in persistence, and access to Today, Challenges, Community, You and Settings. No step totals were recorded. Deeper nested reward and accessibility flows remain to validate. |
| Shared accounts and communities | User-confirmed assisted flow | Two owner-controlled/assisted accounts joined through an invitation and appeared in the member list. No independent cohort claim. |
| Fiber integration | Verified testnet payment | One direct 0.1 CKB payment and matching sender/receiver/receipt states; see `FIBER_EVIDENCE_SUMMARY.md`. Do not repeat a payment for the demo. |
| Campaign funding | Ledger reservation verified | 0.2 CKB reserved from sponsor Wallet in Walk’s internal ledger; not a Fiber transfer. Disclose the distinction. |
| Website / judge interface | Incomplete external check | Claude owns deployment. The approved design is locked. Do not claim a fully judge-validated external experience until Claude confirms it. |
| Public API route | Current route responds | HTTPS `/health` 200; unauthenticated `/v1/me` 401. Host is a laptop; confirm reachability from a separate network before judge day. |
| Market evidence | Problem context only | WHO inactivity statistic is not Walk TAM. Audience and sponsor model remain hypotheses. |
| Adoption | Limited, anonymized report ready | Nine accounts classified as owner-controlled, assisted, synthetic, internal, or unclassified; none verified independent. Owner must resolve unclassified accounts. |
| Demo video | Missing | Record a truthful end-to-end demo using real Health Connect data and existing payment receipt. No mock payment or simulated steps. |
| Team details | Missing | Owner to provide names and roles for submission; do not infer. |
| PMF, acquisition, GTM | Hypothesis only | Write as proposals; no paid demand or retention evidence is verified. |
| Fiber technical explanation | Draft complete | Use the evidence summary and architecture description; state testnet, off-chain Fiber payment, and internal ledger treatment accurately. |
| AI-use disclosure | Owner confirmation needed | Follow the organizer’s required format; no disclosure has been submitted. |
| Eligibility | Owner/organizer confirmation needed | First project commit predates hackathon start; ask organizer whether continuation qualifies. |
| Private source backup | Private repository prepared, empty | Sanitized local history is ready for review. No push has occurred. Owner approval is required before upload. |
| Encrypted offsite backup | Complete, owner verified | Owner reports the encrypted archive and checksum were uploaded to restricted Google Drive storage and the uploaded SHA-256 was independently verified. A full live-node restore has not been rehearsed. |
| Google Drive APK | Not published | Google Drive remains primary. Do not replace the existing APK without approval. |

## Demo script

1. Install only the owner-approved candidate APK, preserving data with `adb install -r`.
2. Show Today and refresh genuine Health Connect activity without reading totals aloud unless the participant consents.
3. Open an already funded challenge, show its actual completion rule and date, and join using the authorized test account.
4. Show the activity-review state, eligibility, existing claim receipt, and matching Fiber payment hash.
5. Explain that the 0.2 CKB campaign reservation and Wallet credits are internal ledger entries; the 0.1 CKB reward is the direct Fiber testnet payment.
6. Open the community and invitation/member view using owner-controlled test accounts; disclose that they are not independent users.
7. Stop without triggering another payout.
