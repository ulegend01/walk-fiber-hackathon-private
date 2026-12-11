# Consumer experience audit: one checklist (2026-12-11)

[PERSONAL ACTIVITY DETAILS REMOVED]

| Area | What to exercise | Status | Evidence / next step |
|---|---|---|---|
| Campaign link, signed out | Open `/c/<id>` then Open in Walk | Needs owner | Guest view built and unit-tested on the backend; device test requires sign-out |
| Campaign link, signed in | `walklab://challenges/<id>` | Done-device | Opens campaign detail |
| Link when Walk not installed | Public page shows Download and instructions | Done-auto | Page tests; install-then-reopen needs a second phone or owner |
| Invalid link | Unknown id | Done-device | "Challenge not found" earlier; 1.4.8 candidate shows "We could not find this campaign" with Browse challenges |
| Upcoming / full / cancelled campaign | Public page and in-app | Done-auto | PUBLIC PAGE states test; in-app upcoming shown for Gentle walk station |
| Keyboard obstruction | Fields in auth, faucet amount, deposit, withdraw, feedback | Open | Not tested on device |
| Large font (1.6) | Main screens | Done-device (partial) | One clipping bug fixed in 1.4.6; share sheet and guest view not rechecked |
| Small screens | 320 dp width | Open | Not tested |
| Offline / slow network | Open app, Challenges, wallet with network off | Open | Needs controlled network toggle; not run |
| Session expiry | Expired token on a campaign page | Done-auto (backend) | 401 handled by guest fallback; device Needs owner |
| Account switching | Sign out/in as another user | Open | Needs second account on phone |
| Health Connect denial / revocation | Deny, then recover from the app | Open | Needs owner (system permission) |
| Loading and empty states | Wallet, Challenges, Activity with no data | Partial | Seen with owner data only |
| Misleading errors | "Authentication is required", faucet contradictions | Fixed | Guest view; faucet receipt state |
| Technical jargon | Wallet/funding wording | Open | Review pass pending |
| Dead ends | Not-found, offline, empty Discover | Partial | Not-found fixed in 1.4.8 candidate; others open |
| Share and Save | Share, Save, long names, big numbers | Needs owner | Gallery in 1.4.8 candidate exports labelled samples |
| Faucet | Success, reopen, duplicate | Done-auto + live read | 12/12 isolated journeys; live reopen of the owner's settled payment shows a receipt |

Light-only theme is intentional. Under Android dark mode Walk stays light (seen on the phone). No dark theme was added.

[PERSONAL ACTIVITY DETAILS REMOVED]
Exercised: Challenges (list, detail of an owned campaign), Social, Profile, Wallet, Claims, Friends, Sponsor dashboard, Feedback, Activity day view, share sheet (style, format, Save), Invite a friend.
Fixed in build 58: Claims page said "Walk does not hold a balance for you", contradicting the Wallet; back button said "Challenge" on a general page; campaign detail said "0 of 4 reward places taken" while the list said "3 of 4 places left" (now "participants rewarded so far").
Found, not fixed: Social shows the same totals for two communities with the same members (accurate, but reads as a duplicate); "Community goal: 68,636 of 41,000" does not say the goal was exceeded; Sponsor dashboard shows "No limit" allowance for the host account.
**Not exercised** (needs you or a second device): keyboard obstruction, large fonts, offline and slow network, session expiry, account switching, Health Connect revoke and recovery, signed-out acquisition. See `OWNER_CHECKLIST.md`.
