# Eligibility timeline for the hackathon "new project" rule

Source of this document: the Git history of this repository (read-only; history has not been altered). Git shows what was committed and when; it cannot show work or ideas that were never committed. Only the owner can say what happened outside Git (earlier experiments, planning, other repositories). Nothing here claims Walk is eligible or ineligible; that decision belongs to the organisers.

**Official dates (announcement, UTC):** registration opened 27 Nov 2026; preparation sessions 30 Nov - 4 Dec; hackathon 4 - 18 Dec; submissions close 18 Dec 23:59 UTC.

| Date (commit time) | Commit | What it contains |
|---|---|---|
| 2026-12-02 17:31 +01:00 | `1cd8805` "Initial commit" (project folder named `health-connect-lab`) | A generic Expo starter: 15 files, 6,240 lines of which about 6,056 are the package lock file. The app file is a 20-line template; the app name is `health-connect-lab`. No Walk features, no Health Connect code, no backend. Two days before the hackathon start and inside the preparation week. |
| 2026-12-07 11:18 | `731e22a` "Build secure Walk platform and standalone Android release" | First Walk code: backend (accounts, Fiber client, wallet-less challenge funding, database), sponsor and claims screens, onboarding, domain logic. This is three days after the hackathon start. |
| 2026-12-07 to 2026-12-08 | `4860cbd` to `211a889` (11 commits) | Walk 1.2.0 fitness experience, Fiber testnet challenge, human-review activity evidence, first APK. |
| 2026-12-09 | 78 commits | Wallet, communities, friends, social sharing, sponsor campaigns, reserved places, milestones, claims. |
| 2026-12-10 | 14+ commits | Alpha 2 candidates, review deadline, fixtures, isolation fixes. |

Totals at the time of writing: 104+ commits between 2 Dec and 10 Dec 2026; the only commit before 4 Dec is the starter scaffold.

**What existed before the hackathon start:** the Expo starter template only (as far as Git shows). **What was created during the hackathon:** every Walk component: the product, backend, Fiber integration, wallet, challenges, social features and tests.

**What Git does not show (owner to state truthfully):** whether a Health Connect experiment, notes, designs or code existed before 2 Dec outside this repository, when the Walk concept was first decided, and whether any code was copied from earlier work. The folder name `health-connect-lab` suggests a Health Connect experiment; the history shows no such code before 7 Dec.

## Draft message to the organisers (edit it so it is true in your words, then send it yourself)

> Hello, we are registered for the Fiber Network Product Hackathon with a project called Walk, a consumer fitness and social app for Android with community and sponsored wellness challenges that use Fiber for funding and payouts.
>
> Before we submit we want to confirm the "new projects only" rule applies correctly to us. Our repository was created on 2 December 2026 from a standard Expo starter template (no product code), and all Walk functionality, including the backend, Fiber integration, wallet and challenge features, was written between 7 December and now, after the hackathon began on 4 December. The repository folder is still called "health-connect-lab" from when we first created it. [Add here, only if true: any earlier prototype, notes or code outside this repository, and what it was.]
>
> Could you confirm that this counts as a new project, or tell us what you need from us? Our full commit history is available to judges. Thank you.

Do not send this until the bracketed sentence has been completed honestly or removed.
