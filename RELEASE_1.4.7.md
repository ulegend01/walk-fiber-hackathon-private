# Walk 1.4.7 (alpha 6) release notes

## Changes
- **Guest campaign journey.** Opening a shared campaign without an account now shows the campaign (cover, status, reward pool, places, dates, milestones) instead of "Authentication is required". Joining asks for an account, remembers the campaign, and returns to it after sign-up. Challenges also lists open public campaigns for signed-out people. Public endpoints return campaign information only (no participants, wallet or funding data).
- **Public campaign page redesigned** (server-rendered, no scripts): reward pool first, places, dates, milestones, one primary action, download link, expandable rules, test-network notice, preview images for link sharing.
- **Faucet.** A settled request replaces the form with one receipt (amount, network, status, time) and a Return to Walk button (or back to campaign funding). Reopening a settled invoice shows the receipt, never an error. Duplicate, ownership and expiry protections are unchanged.
- **Share cards.** Separate compositions for day, personal best, streak, week, challenge/milestone result and campaign invitation, in Post (4:5) and Story (9:16). Explicit Share or Save; nothing is automatic. The campaign card carries a QR code.
- **Admin.** Campaign-link funnel (page views, download requests by source, guest views, registrations, returns to campaign) and sharing attempts. Download requests are not installs; share attempts are not deliveries.

## Not done / known limits
- Deferred deep linking is **not** implemented. After a fresh install the link does not reopen automatically: the person opens the link again, or finds the campaign in Challenges (listed for guests).
- A clickable link is not attached to a shared image (the Android share API used here sends the image only).
- Dark theme: Walk is light-only by design.

## Rollback
The previous APK `Walk-1.4.6-arm64.apk` stays in artifacts; point `androidApkPath` in `backend/src/server.mjs` and the version/hash in `backend/public/index.html` back to it and restart with `backend/restart-api.ps1`. Database changes in this release: none.
