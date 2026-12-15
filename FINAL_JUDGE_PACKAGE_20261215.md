# Walk · Fiber Product Hackathon

## The product

Walk helps people build a walking habit through daily goals, activity history, achievements, and challenges. Communities add invitations, membership and leaderboards. A wallet is optional for ordinary fitness use.

The initial audience is people who want social accountability for walking and organizers who want to run walking campaigns. Sponsor-funded challenges are a proposed business model. Demand, pricing and market share remain unvalidated. WHO estimated that 1.8 billion adults were insufficiently active in 2022. This provides problem context and does not measure Walk’s addressable market. See [WHO](https://www.who.int/news/item/26-06-2024-nearly-1.8-billion-adults-at-risk-of-disease-from-not-doing-enough-physical-activity).

## Architecture

- Android uses Expo, React Native and TypeScript. Health Connect supplies permissioned step records. Local goals and history work without a shared account.
- The Node.js API uses persistent SQLite for accounts, communities, campaigns, claims and ledger entries. The HTTPS public route reaches the API through Tailscale Funnel. The host laptop must remain online.
- Two owner-operated Fiber testnet nodes communicate through private loopback RPC. The client has no node credentials or direct RPC access.
- Activity checks exclude manual records and check source, overlap and replay. Device integrity alone does not establish physical movement. Production verification fails closed when a trusted verifier is unavailable. The separately authorized testnet human-review policy has limited scope.

## Fiber evidence

One genuine off-chain testnet Fiber payment of 0.1 CKB was reconciled between sender Node B, receiver Node A and the Walk receipt. Payment hash `0x6edf3fb1bcb76d99ab8d7d6993c7e08f236c0c724c1688c64bdbf988348ebbf0`.

The challenge’s 0.2 CKB budget was reserved internally from the sponsor’s Walk Wallet. That reservation was not a Fiber transfer. The direct reward payout and internal ledger entries reconcile as described in [Fiber evidence](FIBER_EVIDENCE_SUMMARY.md). Milestone Wallet credits are internal credits. Direct milestone-to-invoice payouts remain unimplemented. Raw invoices, health records and node payloads are withheld from the public package.

## Validation and limitations

The documented demonstration used owner-controlled or assisted accounts. Account classifications and independent adoption are still being reviewed. Do not count unclassified accounts as independent users. There is no validated revenue or retention claim.

The Android 1.4.11 ARM64 rc2 candidate has version code 21 and uses the existing signing certificate for in-place upgrades. See [release validation](WALK_1_4_11_RELEASE_VALIDATION.md). The certificate is a debug certificate and production signing requires an approved key-custody strategy. The candidate is not published.

Testnet CKB has no real-money value. Hosting depends on the laptop and network. Production attestation, independent adoption and wider device coverage remain limitations. A full live-node recovery rehearsal has not been performed. The owner reports that the encrypted offsite archive and checksum were independently verified in restricted Google Drive storage.

## Judge walkthrough

1. Obtain the approved APK from the Google Drive link on the product site when the owner publishes the candidate. Compare its SHA-256 with the release checksum.
2. Install on an ARM64 Android device with Health Connect. Grant step-read access only if you choose to track activity.
3. Explore Home, Activity and free Challenges. Sign in to use shared communities, invitations and leaderboards.
4. Open the sponsored challenge and review its requirements and reward state. Eligibility depends on verified activity and the applicable review policy. Do not expect a payout on an unverified device.
5. Use the reconciled receipt in the evidence package to explain the completed testnet transfer. No new payment is required for the demonstration.

See [submission readiness](SUBMISSION_READINESS.md) for outstanding organizer decisions and [deployment guidance](DEPLOYMENT.md) if present in the checkout. Judge access depends on the approved public deployment and APK distribution. Team details, eligibility, AI-use disclosure and the demonstration video require owner confirmation.
