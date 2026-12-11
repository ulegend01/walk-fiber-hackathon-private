# Walk Admin redesign — report (2026-12-11)

## 1. What was wrong before
One page of tabs ("Users & roles", "Finance & faucet"…) that mixed jargon (roles, shannons, step-up), asked for a reason and password on every change, had no detail pages,
no date ranges, no funnels, no plain-language permissions, no way to open a transaction, and a faucet form that saved everything at once. It was a tool for the developer, not the owner.

## 2. What was redesigned
A sectioned product: sidebar (Overview · Users · Challenges & campaigns · Communities · Wallets & transactions · Faucet · Evidence reviews · Feedback · Administrative activity · Analytics · Settings · Advanced),
hash-routed detail pages, one design system (Walk forest/lime, readable tables, status chips, inline-SVG bars/funnels, responsive with a drawer menu on phones). Wording is plain ("Can receive testnet CKB", not role names).
Research used: Stripe (object-centred navigation, notifications on the home page, detail pages with linked records), PostHog (funnel steps, "insufficient/incomplete data" handling), Firebase (say plainly when data is delayed/missing).

## 3. Behaviour changes (backend)
* **Default access policies** (Settings; stored in `platform_settings`): wallet access, sponsoring, reward participation, faucet ownership proof. All default to *by approval*, so **nothing changed live**.
* **Effective permissions** = direct grants + default policy − restrictions; restrictions always win; every row shows its source. Six plain-language permissions per user.
* **Sponsorship**: a user who passes the policy gets a grant created on first use with *no artificial cap*; caps are an optional restriction. Funding, escrow, reward reservation and liquidity checks are untouched. [ACCOUNT IDENTIFIER REDACTED]'s uncapped grant and all audit rows are preserved (verified on the live DB after deploy).
* **Faucet v2**: lifetime allowance 0 = no limit, cooldown, per-field partial saves, impact preview (never writes), recipients/pending/usable-liquidity stats, request history per user, ownership ticket (HMAC, 30 min, bound to one invoice and its owner, in the URL fragment), `via` recorded per request.
* **Recent-authentication window**: one password confirmation opens a 10-minute window for ordinary sensitive changes; administrator-role changes always re-ask; reads never ask. Widening default access needs the owner.
* **Health watchdog**: every minute the API samples its own health, both Fiber nodes, the public address (when configured) and the database (hourly integrity) into `system_health`; Overview shows a banner, Advanced shows 24-hour uptime.
* **Private admin door** for Tailscale access (`admin-private-listener.mjs`): admin-only, loopback-bound, strips forwarded headers. **Not exposed** — enabling `tailscale serve` needs your approval.
* **Recovery**: `backend/recovery-status.ps1` (read-only), documented limits of boot-time start.

## 4. Current live state (read from the live database after deploy)
* **Faucet**: enabled and **not paused** (you opened it). Budget 20 CKB (1 spent, 19 left), 5 CKB per request, 10 CKB daily, 10 CKB lifetime, reserve 300 CKB, cooldown 0. Node A: 395 CKB local / 4 remote; usable above the 300 CKB reserve = 95 CKB.
* **Prepared, not applied**: budget **200 CKB**, **50** per request, **50** daily, **no lifetime limit (0)**, reserve **100 CKB**. Against Node A's 395 CKB that leaves 295 CKB usable (> 199 CKB of remaining budget), so the faucet would never hit the liquidity floor. Apply from Faucet → each field → Save (preview shows the effect before saving).
* **Default access policy**: all three set to "only people I approve"; faucet ownership proof off. No policy rows exist (code defaults).
* **Sponsorship policy**: [ACCOUNT IDENTIFIER REDACTED] uncapped (`cap_mode none`, 2 CKB allocated, reason recorded). Others need approval until you change the policy.
* **Roles**: only [ACCOUNT IDENTIFIER REDACTED] is super administrator; no other account's permissions changed.
* **Financial reconciliation (live)**: ledger sums to 0; user wallets 2 CKB; campaign escrow 0; `external:fiber` −2 CKB; Node B backing 395 CKB remote / 4 local; no uncertain payments; one settled faucet payment.
* **Analytics available**: 18 app events (2 opens, 16 screen views — your phone), 1 download request, registrations/community/campaign/faucet/wallet figures from the database. DAU/WAU/MAU, retention and onboarding funnels say *Insufficient data* until more people use the app.

## 5. Verification
* Backend suite: all passing after the changes (35 platform tests incl. policy, permissions, step-up window, faucet v2, read models, private listener; full suite 118 tests; two time-of-day flakes in the fixture generator, which fail between 00:00–03:00 UTC, were fixed).
* **Browser journeys** (`tools/admin-e2e/journeys.mjs`, headless Chrome on an *isolated* copy; never the live service): sign-in with password + authenticator, all 13 pages, user/campaign/transaction detail, change a default policy (password asked once), restrict and restore a permission, save one faucet limit with preview, phone layout (no overflow, menu closes), sign-out, no console/server errors — **23/23 pass**. Screenshots: `artifacts/shots/`.
* Live after deploy: `/health` ok; `/admin` local 200, API unauthenticated 401, public address 404 for admin page and API; faucet info unchanged; health samples recorded.

## 6. Candidate 12 device checks (13T, owner)
Open Wallet → the pending 1 CKB deposit should be listed → tap it: the **same** invoice and QR reopen (not regenerated) → "Get testnet CKB (Walk faucet)" now attaches an ownership ticket. Home/steps/data must be intact. For campaign funding: Wallet → campaign awaiting funding → same invoice, with the faucet shortcut. Not yet confirmed by you.

## 7. Remaining limitations
* No dispute workflow (rejected evidence can be re-submitted). Reviews are done in the app, not in Admin.
* Retention and onboarding funnels need app events that older installs do not send; only the newest APK (Candidate 12) does.
* Walk services start at Windows sign-in, not power-on; the laptop must be on and signed in. Private phone access via Tailscale is built but not switched on.
* Default-policy "funded wallets" counts any credited deposit or positive balance.
* Candidate 12 is not published; Alpha 2 remains the public download.

## 8. Hackathon priorities (freeze Dec 15, submit Dec 17, deadline Dec 18 23:59 UTC)
1 Owner device validation of Candidate 12 → publish only after it passes. 2 Apply the revised faucet settings, invite 3–5 real independent testers (mark them *Independent*). 3 Judge-facing site refresh and 3-minute demo recording. 4 Submission package. 5 Visual/accessibility pass on the app.
