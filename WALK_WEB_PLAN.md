# Walk Web implementation plan (plan only; no rebuild started)
Goal: let people experience Walk without installing an APK. Separate from the approved marketing site: new routes under `/web` (or `/space`), own CSS and script, no change to `website-lab/site` pages, design, or `/space`'s current markup until you approve. Any visual decision comes to you first. Based on `website-lab/SPACE-AUDIT.md` and the routes in `backend/src/http-server.mjs`. Effort estimates are rough working days for one agent.

## Hard limit
Steps, Health Connect and device sync exist only on Android. The web cannot, and must not, fake them: no typed-in steps, no simulated activity on real accounts. A "demo" must use clearly labelled sample data and never count as adoption.

## Tier 1: deliverable quickly with endpoints that already exist (about 3 to 4 days)
| Experience | Endpoints (all exist) | Notes |
|---|---|---|
| Browse public challenges and details without an account | `GET /v1/public/campaigns`, `/v1/public/campaigns/<id>`, share page `/c/<id>` | Already public and tested. Add rules, dates, reward summary, places left. |
| Sign up and sign in (kept) | `/v1/auth/register`, `/v1/auth/login`, `/v1/me` | Add the missing self-service path: password reset needs a small backend addition (email delivery does not exist), so for now show "ask the organiser" honestly. |
| Join a free challenge or a public sponsored challenge | `/v1/free-challenges*`, `/v1/challenges/<id>/join` | Joined progress will read 0 until the phone syncs; say so. |
| Communities: discover, join by invitation, see members and leaderboard | `/v1/communities*`, `/v1/community-discovery`, `/v1/invitations/accept`, `/leaderboard`, `/movement` | Read-heavy; shows what friends walked from phones that shared. |
| Friends and rankings (read) | `/v1/friends*`, `/v1/social/overview` | Read-only first. |
| Rewards history | `/v1/claims`, `/v1/rewards` | Already in `/space`. |

## Tier 2: after the submission (about 4 to 6 days)
Organiser and sponsor tools: create and manage campaigns (`/v1/sponsor/*`, `/v1/campaigns/<id>/manage|amend|cancel|visibility`), human review of activity (`/v1/testnet-demo/*`), wallet view, deposit invoice, withdrawal preview (`/v1/wallet*`). Reuses server rules, so the work is screens and confirmations. Replace the manual payout-invoice paste with the wallet claim path.

## Tier 3: needs new backend work
Password reset and email verification (needs an email provider), notifications, web push, a labelled sandbox "demo walker" that runs on a separate fixture database (never the live one).

## Order of work and acceptance
1. Guest explore plus sign-in plus join (Tier 1 rows 1 to 3). 2. Communities and friends read views. 3. Polish and accessibility. Each step: isolated-fixture test run like `backend/test-env/site-verify.mjs`, keyboard and 360 px checks, no change to approved pages, deploy only with your approval. Escape hatch: `WALK_SITE=off` or a route-level switch.

## Decisions needed from you
1. Audience first: walkers trying Walk, or organisers and sponsors? (Recommended: walkers, via guest explore.)
2. Approve a visual direction for Walk Web (it must not borrow the landing page's styling unless you say so).
3. Whether a labelled demo mode on fixtures is wanted at all.
