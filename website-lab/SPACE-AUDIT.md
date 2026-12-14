# Read-only audit of /space (the existing web application)
Source read: `backend/public/app.js` (337 lines, served unchanged at `/assets/walk-web.js`), the `#walk-space` markup, and the routes it calls. Nothing was modified. Tested only on an isolated synthetic server.

## What it does today
- **Account:** register (name, handle, email, password), sign in, sign out, change password. Session token kept in `sessionStorage` (cleared when the tab closes; cleared on any 401).
- **Challenges tab:** lists every challenge the account may see (`/v1/challenges`), details, participants, eligibility; join; claim a reward by pasting a Fiber payout invoice; "check funding" for sponsors.
- **Sponsor tool:** a basic "Sponsor a testnet challenge" form (name, description, step target, dates, reward per person, budget) for accounts with the sponsor role; hidden once a funded challenge exists.
- **Communities tab:** list mine, discover, create, join, create one-use invitations, accept an invitation code, view members.
- **Rewards tab:** claim history (`/v1/claims`).
- Verified working end to end in the browser against the isolated server: register, sign out, sign in, tab switching, challenge list (8 items).

## What it cannot do (by design or by age)
- No steps or Health Connect (Android only); it explicitly states no steps can be entered.
- Behind the Android app: wallet (deposit, withdraw, balance), milestone campaigns, campaign management (amend, cancel, visibility, covers), sponsor review of activity evidence, free personal challenges, friends and social sharing, share cards and QR codes, profile and badges, feedback, notifications, language and accessibility settings.
- The sponsor form uses the original single-reward model, not the current campaign model; it likely cannot express what the app can.

## Risks and gaps found
1. **Claims require pasting a payout invoice** by hand: error-prone for ordinary users and unlike the app's wallet flow.
2. **No self-service password reset or email verification surfaced in the web app** (password reset exists only as an operator command). A forgotten password is a dead end.
3. **Session in `sessionStorage`:** safe from cross-site cookies, but any script on the origin can read it. Mitigated by CSP (`script-src 'self'`) and no third-party scripts; 14 `innerHTML` writes exist and must be checked to ensure each escapes server values (an `escapeHtml` helper exists).
4. **State is not live:** data loads on open and on refresh buttons only; no polling.
5. **Accessibility:** tabs are marked as `role=tab` but keyboard arrow handling and focus management were not verified; error and success messages use `role=status`.
6. **Mobile layout:** works at 375 px in the new wrapper; dense item cards are plain.
7. **Duplicated logic risk:** the web form validates less than the API's campaign rules, so it relies on server errors for guidance.
8. It is one 337-line script with global state, no tests of its own (the API behind it is covered by the 159 existing tests).

## Feasibility of a fuller Walk Web (no build started)
- Feasible: the API already serves everything a web client needs (same `/v1` routes the app uses). Wallet, campaign management, sponsor review and sharing could reuse them.
- Not feasible on the web: reading steps, Health Connect consent, device attestation.
- Decision needed before any rebuild: audience (sponsors/organisers vs walkers), whether walkers should be asked to use the app only, and whether any change to look and feel is wanted (you must approve any visual change).
