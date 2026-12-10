# Walk post-Alpha-2 report (2026-12-10)

Legend: **Implemented** = code exists. **Auto-tested** = automated tests pass (105 backend tests, domain/QR/isolation/upgrade groups, tsc and lint clean). **Mock-tested** = tested against a simulated Fiber node only. **Device-verified** = performed on a phone. **Live** = running on the public service now.
Nothing in this report is device-verified or live unless it says so. **The new backend code has NOT been deployed**; the live service still runs Alpha 2 code, so the faucet and Walk Admin URLs below do not exist publicly yet.

## 1. Alpha 2 preserved
Alpha 2 (1.4.0, versionCode 10) is untouched and still the public download (SHA-256 7f9223e5…7664). Tags `checkpoint-alpha2-published-20261210`. No accounts, balances, ledger rows, payment evidence or backups were modified. Migration was run on a **copy** of the live DB: integrity ok, the single sponsor grant (cap 2 CKB, allocated 2 CKB) copied unchanged, 0 roles, faucet disabled+paused.

## 2. Role architecture (implemented, auto-tested)
Server-enforced roles in `user_roles`: wallet_user, sponsor, reviewer, reward_participant, admin, super_admin (super implies admin; accounts may hold several). Legacy wallet allow-list and sponsor grants are read as wallet_user/sponsor. Only a super administrator grants/revokes `admin`; the first super administrator can only be created by the host-only command `backend/src/admin-bootstrap.mjs` (not reachable over HTTP; a second super admin cannot be created via the app). Wallet access cannot be revoked while the account holds funds.

## 3. What [ACCOUNT IDENTIFIER REDACTED] actually is (read-only audit of the live DB)
[ACCOUNT IDENTIFIER REDACTED] is **not** a super administrator. No admin role existed (the old code demoted any `admin` at every start). [ACCOUNT IDENTIFIER REDACTED] = sponsor + wallet user + listed as reviewer in the demo-policy file, with a hard-coded 2 CKB sponsor cap. [ACCOUNT IDENTIFIER REDACTED] = wallet user. Sly, [ACCOUNT OR DEVICE IDENTIFIER REDACTED] = ordinary users.

## 4. Sponsorship policy (recommendation; nothing changed live)
Separate concepts, shown separately in Admin: wallet balance, campaign escrow, sponsor allowance, faucet allowance, Fiber liquidity. A cap is not needed for solvency (a campaign opens only after genuine funding; the ledger enforces escrow), so recommend: new sponsors get an explicit modest allowance; trusted accounts and the owner get "no artificial cap" (super admin only, password re-entry). Real checks (funding, escrow, ledger, allocations) stay on. The old 1-or-2-CKB database restriction is removed by migration; history is kept in `sponsor_allowance_events`.

## 5. Proposed live admin configuration (needs approval)
(a) Run the bootstrap command to make **[ACCOUNT IDENTIFIER REDACTED]** (the owner account) super administrator, (b) grant wallet_user to approved testers, (c) later: sponsor allowances, reviewer/reward_participant roles for tester campaigns. Role-based review for non-policy campaigns is implemented but is inert until roles are granted; the legacy policy file for the existing campaign is unchanged.

## 6. Pending deposits (implemented, auto-tested; app **not yet device-verified**)
Tapping a pending deposit reopens the original invoice (loaded from the server, never regenerated) with amount, asset, network, created time, expiry, status, QR, Copy, Share, Check payment status, Get testnet CKB, "Remove from my wallet" (hides only; the invoice stays valid and is still credited once if paid; a real invoice cancel is not implemented). Expired shows "Generate a new invoice". Survives restart/re-sign-in because it is server-side. Campaign-funding pending requests already reopen by campaign (existing behaviour, not re-tested on device).

## 7. Faucet
Research: faucet.nervos.org (page content did not render in my fetch; the Fiber browser-node page links it as the on-chain testnet CKB source, so it appears to be on-chain only); fiber.world browser node runs a Fiber node in the browser, supports keysend, **creates no invoices**; invoice guide: prefix `fibt`, bech32m, expiry in seconds, states Open/Paid/Cancelled/Expired; getfiberstudio is a local node manager, not a faucet. No suitable invoice-paying faucet exists, so Walk built its own.
Architecture (implemented, auto-tested, **mock-tested only**): page `/faucet`, API `/faucet/api/*`. Pays only invoices Walk created (wallet deposit or campaign funding) for approved accounts, with matching amount, unexpired, still Open on Walk's node. Payer is a separate designated node (Node A over loopback), never user balances or escrow; it never writes the ledger (Walk's normal Fiber-confirmed deposit check credits). Controls: closed+paused by default, global budget, per-request, per-user total/daily, minimum reserve, per-user allowance override, rate limits, one-request-per-invoice idempotency, concurrent-request protection, uncertain outcomes never resent (lookup-only reconciliation), definite refusals retriable max 3, emergency pause and env kill switch, audit log. Amount shown is always the invoice's.
Live funding proposal (**approval needed, not activated**): payer Node A, actual liquidity read today: Node A local 396 CKB / remote 3; Node B local 3 / remote 396; both ChannelReady. Because Node A has one channel (to Node B) only Walk-created invoices are payable, and every faucet payment moves testnet CKB from Node A to Node B's side (our own two nodes; no external value). Proposed limits: global budget 20 CKB, per request 5 CKB, per user total 10 CKB, per user daily 10 CKB, keep 300 CKB reserve in Node A.
Ordinary testers receiving invoices: no-node route found. They cannot withdraw to an external wallet without running a Fiber node; the Walk Wallet deposit/faucet path is the practical test route. The hosted-LSP docs page was not read.

## 8. Walk Admin (implemented, auto-tested; not deployed)
`/admin`: password + TOTP authenticator (secret AES-256-GCM sealed with a host-held key outside the DB/repo), code replay blocked, 5-failure/10-min throttle, 30-min idle / 8-h session, password re-entry plus recorded reason for sensitive actions, append-only audit (database triggers block edit/delete). No SQL or Fiber RPC endpoints; unauthenticated and ordinary-user tokens rejected (tested). Emails masked. Views: overview, users and roles (grant/revoke, sponsor allowance, faucet allowance, cohort labels), finance (liabilities, escrow, backing, liquidity, deposits, withdrawals, uncertain payments, sponsor grants, faucet, warnings; no balance editor), communities and challenges, feedback triage, audit log. Optional loopback-only mode.

## 9. Analytics (implemented, auto-tested)
Whitelisted events only (no steps, health data, location, invoices or free text), install code, download requests counted separately from installs, honest retention (D1/D7/D30 shown only after enough tracking days), cohort labels (development / owner_test / synthetic / independent / unclassified) set by admin. Tracking begins when candidate 12 is installed and the backend is deployed; nothing is back-filled. App discloses it in Settings > Usage statistics.

## 10. Candidate 12
`artifacts/Walk-1.4.1-candidate12-arm64.apk`, 53,942,595 bytes, SHA-256 `7c8d56da77ed36be0a15af514f1bac5a8333f154d55dcf0f2f96230b79e37cd4`, version 1.4.1, versionCode 11, same signer as Alpha 2 (fac61745…3b9c, so it upgrades in place), embeds https://[HOSTNAME REDACTED], bundle contains no admin/TOTP key strings. **Not installed anywhere, not published, no upgrade test run on a device.**

## 11. Not done / limitations
Visual and accessibility audit of all screens (not performed); judge-site refresh with new screenshots and demo checklist (not done; screenshots in repo are from Alpha 2); admin dashboard not visually checked in a browser; Windows-reboot recovery not tested (see OPERATOR_GUIDE.md; `WalkDemoTunnel` task is Disabled); no independent testers yet; invoice cancel not implemented; app deposit screens and tracker not device-verified; cohort tagging empty.

## 12. Decisions needing authorization
See the closing question in the chat message.
