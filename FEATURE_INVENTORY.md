# Walk feature inventory (v1.3.0)

Status key: **Device** = exercised on a real Android phone (Xiaomi 13T) by a person; **Auto** = covered by automated tests (25 domain assertions plus invoice assertions, 19 backend tests); **Code** = implemented, not yet exercised beyond type-check and lint; **Simulated** = tested against a stand-in; **Planned** = not built. Anything marked Code has not been shown to work end to end.

| Area | Feature | Status | Notes |
| --- | --- | --- | --- |
| Activity | Health Connect step read (read-only) | Device | Permission granted; installed in place without losing data |
| Activity | Today dashboard, goals, history | Device | Local profile, works without an account |
| Activity | Free on-device challenges | Device | No account or wallet needed |
| Evidence | Single-source selection `platform-sensor-first-v1` | Device, Auto | Excludes manual, unknown, overlapping, midnight-spanning records |
| Evidence | Reward-eligible vs Today totals explained | Device | Explanation shown on the challenge screen |
| Accounts | Register and sign in (app) | Device | scrypt-hashed passwords |
| Accounts | Register and sign in (web) | Auto | Fixed this phase; the public site has not been exercised in a normal browser by me |
| Accounts | Password change that revokes all sessions | Auto | Web form and Settings panel are Code only until the 1.3.0 APK is tried |
| Accounts | Sign-in throttle (8 failures / 10 min per email) | Auto | In-memory; resets on restart |
| Security | Secrets rejected in URLs; CSP `form-action 'none'` | Auto, public host checked | `?password=` returns 400 on the live host |
| Communities | Create, discover, join, invite, leaderboard | Auto, partly Device | Web and app share the API |
| Sponsor | Fund a testnet challenge by Fiber invoice | Device | Funding was done earlier; no new funding this phase |
| Review | Separate-sponsor human review of evidence | Device | Participant cannot review themselves |
| Rewards | Eligibility, claim, Fiber payout, receipt | Device | One real 1 CKB testnet payout, verified on both nodes |
| Rewards | Duplicate and replay protection | Simulated | Run on a DB copy with a Fiber stub that fails on any send; also covered by backend tests |
| Rewards | Exhausted-pool and completed states | Code | New in 1.3.0 (web and app) |
| Rewards | Paste invoice from clipboard | Code | New in 1.3.0 |
| Rewards | Scan invoice QR code | Code | New in 1.3.0; asks camera permission only when tapped |
| Operations | Payout worker idle-safe with sanitized logs | Auto | The earlier "tick failed" noise is explained and closed in `DEVLOG.md` |
| Delivery | APK download from the public host | Device | GET and HEAD; 404 JSON if the file is missing |
| Production | Cryptographic attestation (Play Integrity / key attestation) | Planned | Fail-closed until a verifier is configured |
| Production | Mainnet payouts | Planned | Refused by design |
| Production | Protected release signing key | Planned | Current APK uses the local debug certificate |
| Production | Always-on hosting | Planned | Runs on one Windows computer behind Tailscale Funnel |
| Platform | iOS | Planned | Health Connect is Android-only |
