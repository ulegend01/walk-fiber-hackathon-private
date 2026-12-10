# Walk Admin and Faucet: owner guide

## Where things are
- **Walk Admin (private, this laptop only):** http://127.0.0.1:8787/admin . It is deliberately NOT reachable through the public internet address (that returns "not found"). Open it in a browser on the laptop that runs Walk.
- **Faucet (public page):** https://[HOSTNAME REDACTED]/faucet . Currently **closed and paused**; no payment can happen until you open it.
- Candidate 12 APK (not public): `artifacts/Walk-1.4.1-candidate12-arm64.apk`.

## One-time setup of your administrator access (you do this; the secret is shown only in your terminal)
1. In the Walk app: Settings > change your password (the old one may have been exposed; the bootstrap refuses until you do).
2. Open a terminal in the project folder and run:
   `node backend/src/admin-bootstrap.mjs [ACCOUNT IDENTIFIER REDACTED]`
   It shows the account and its ID (check it is yours) and changes nothing.
3. Run it again with the confirmation it prints:
   `node backend/src/admin-bootstrap.mjs [ACCOUNT IDENTIFIER REDACTED] --confirm-id <the ID shown>`
   It prints an authenticator secret once. Add it to an authenticator app (Google/Microsoft Authenticator, Authy). Do not paste it anywhere else, and do not share a screenshot.
4. Browse to http://127.0.0.1:8787/admin and sign in with your Walk email, new Walk password and the 6-digit code.
Backup `backend/runtime/admin.key` offline: it protects the stored authenticator secrets. If it is lost, a reset needs the database to be edited by a developer.

## Make yourself uncapped (do this yourself in the dashboard)
Users & roles > search "[ACCOUNT IDENTIFIER REDACTED]" > Open > **No artificial cap** > reason + password > Confirm. Existing allocations (2 CKB) are kept. Uncapped does not mean free: every new campaign still needs a funding invoice paid in full before it opens, escrow is reserved, and the ledger checks still apply.
To authorise another tester: open them > **Grant sponsor** (enter an allowance in CKB) or **Grant wallet_user**. It takes effect immediately, no restart. **Remove sponsor** stops them creating new campaigns; funded campaigns and participants' entitlements are untouched.

## Sessions and safety
Admin sessions end after 30 minutes idle or 8 hours. Sign-in needs password and a fresh authenticator code (a code cannot be reused). Ordinary Walk app logins never work as admin. Every change asks for a reason and is written to an append-only audit log; granting admin and removing the cap also ask for your password again. There is no balance editor, SQL console or node access.

## Faucet (prepared, closed)
Configured but disabled+paused: global 20 CKB, 5 CKB per request, 10 CKB lifetime and 10 CKB per day per approved user, 300 CKB always kept in Node A. To open: Finance & faucet > Faucet limits… (re-enter values, answer enabled=yes, paused=no) when you want testing to start. Emergency stop: **Pause faucet now**.

## Demo evidence policy and roles
The existing demo policy file (1 campaign, 1 participant, 1 reviewer) still governs that campaign unchanged. For other funded campaigns by an authorised sponsor: the sponsor (or a user with the `reviewer` role) reviews, and a user can submit evidence only if they hold BOTH `wallet_user` and `reward_participant` and are not the sponsor. Nobody holds `reward_participant` or `reviewer` yet. The 5-participant/2-reviewer limits apply only to the policy file, not to role-granted accounts, so granting roles is the controlled way to let testers complete a full campaign.
