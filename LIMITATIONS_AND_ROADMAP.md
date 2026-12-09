# Production limitations and roadmap

## What this release is

A working end-to-end **testnet demonstration**. It shows genuine Health Connect activity, consent, separate sponsor approval, eligibility, a participant invoice, a real Fiber payment, receipt, budget accounting and duplicate-claim protection. It is not a production reward system.

## Known limitations

1. **Human review is not proof of walking.** Health Connect source and recording-method fields are written by the recording app. The demo relies on a sponsor comparing evidence by eye. The two demo accounts are controlled by the same person.
2. **Production verification is fail-closed.** No Play Integrity or Android Key Attestation verifier is configured, so production activity sync and rewards are locked by design.
3. **Single-host hosting.** The API, Fiber nodes and tunnel run on one Windows computer. If it sleeps or loses power the preview is down. Tailscale Funnel is not an SLA.
4. **Debug signing certificate.** The APK is signed with the local debug certificate so updates install in place. A protected release key is required for distribution.
5. **One funded challenge, 1 CKB, now fully paid out.** Further rewards need new sponsor funding, which was not initiated.
6. **Testnet only.** Mainnet is refused. The recipient wallet is a node on the same host standing in for a user wallet.
7. **Rate limiting is in memory.** The sign-in throttle resets on restart and is per email, not per network address.
8. **Android only.** Health Connect has no iOS equivalent; an iOS HealthKit path is not built.
9. **Small-scale data layer.** SQLite on one machine; backups are manual online-backup snapshots.
10. **Browser pane caveat.** The development environment's embedded browser blocks scripts from remote sites, so the public web UI must be tested in a normal browser.

## Roadmap after the hackathon

1. Configure a real attestation verifier and device-bound evidence; retire human review for production assets.
2. Protected release signing, Play distribution or a managed update channel.
3. Move the API to managed hosting with an HTTPS reverse proxy, with the Fiber node on a private network.
4. Persistent, shared rate limiting; email verification and password reset by email.
5. Wallet-friendly payouts: Fiber invoice generation guidance and deep links.
6. Multiple sponsored challenges, budget top-ups, and a sponsor dashboard.
7. Accessibility and localisation audit; iOS HealthKit research.
8. Independent security review before any mainnet use.
