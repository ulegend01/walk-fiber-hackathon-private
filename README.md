# Walk

**A walking companion for daily goals, shared challenges and communities.**

[Visit Walk](https://walk-fitness.pages.dev/) · [Download Android 1.4.11](https://drive.google.com/file/d/1lzCo9wXKj-QVzCrfwFg6o3P4428fd3pk/view) · [Judge guide](JUDGE_SUBMISSION_BRIEF.md) · [Fiber evidence](FIBER_EVIDENCE_SUMMARY.md)

Walk turns permissioned Android Health Connect steps into goals, streaks and activity history. People can walk privately, join a community or take part in a sponsored challenge. A wallet is optional and the core fitness experience works without rewards.

<p>
  <img src="backend/public/site/img/home.jpg" alt="Walk Today screen" width="210">
  <img src="backend/public/site/img/challenges.jpg" alt="Walk challenges screen" width="210">
  <img src="backend/public/site/img/activity.jpg" alt="Walk activity screen" width="210">
</p>

## Product

- Android onboarding, local goals, activity history, achievements and Health Connect reads.
- Shared accounts, community invitations, memberships and leaderboards.
- Free and sponsored challenges with participation, eligibility, claims and receipts.
- A private operator platform for authorized administration and reconciliation.
- A public product site with installation guidance and a live shared-space interface.

The Android release is a sideloaded alpha. The current APK uses debug signing, so it is intended for controlled testing. Verify the downloaded file against SHA-256 3670ccca6e71e976d05fa7e8f043f690324e892e866bb63a1f73da86062b12df. Android may ask permission to install from your browser. Health Connect must be available and permission granted.

## Fiber and evidence

The Node.js backend connects to private Fiber testnet RPCs. The app never receives node keys or RPC access. A reconciled direct payment of **0.1 testnet CKB** has matching sender success, receiver invoice-paid state and a Walk receipt. The payment hash and limits are documented in [Fiber evidence](FIBER_EVIDENCE_SUMMARY.md). Campaign reservations and Wallet credits are internal ledger operations, separate from direct Fiber transfers.

Both nodes were project-operated and the demonstration accounts were controlled or assisted. Testnet CKB has no real-world monetary value. Health Connect source and replay checks plus human review do not prove physical movement cryptographically.

## Architecture

~~~text
Android / public website → HTTPS Walk API → SQLite
                                      └→ private Fiber RPC → testnet channel
~~~

The mobile app uses Expo, React Native and TypeScript. The backend uses Node.js and SQLite. The website uses static HTML, CSS and JavaScript with a Cloudflare Pages worker for narrowly scoped API forwarding. Administration and Fiber RPC remain private. The current shared API depends on an operator-hosted service.

## Run locally

Use Node.js 22 or newer and npm. From the repository root:

~~~sh
npm ci
npm test
npx tsc --noEmit
npx expo lint
node --no-warnings backend/test-env/site-verify.mjs
~~~

The isolated site verification uses disposable synthetic data and mock Fiber. It does not demonstrate real payment settlement or require production credentials. To explore the isolated fixture API:

~~~sh
node --no-warnings backend/test-env/serve-fixtures.mjs 8788
~~~

See [fixture setup](backend/test-env/README.md) and [demonstration instructions](DEMO_REPRODUCIBILITY.md). Stop the local fixture process when finished. For the mobile app, install Android Studio, the Android SDK and Java 17, then use a native development build:

~~~sh
npx expo run:android
~~~

Copy .env.example to .env and set EXPO_PUBLIC_WALK_API_URL to an HTTPS Walk API you control when using shared features. Health Connect requires a compatible physical Android device and native build. Never put secrets in EXPO_PUBLIC variables.

To build and check the static website locally:

~~~sh
node hosting/cloudflare-pages/build.mjs
node hosting/cloudflare-pages/test.mjs
node hosting/cloudflare-pages/preview.mjs
~~~

See [website hosting](hosting/cloudflare-pages/DEPLOYMENT.md) and [backend deployment](DEPLOYMENT.md). Live Fiber operation requires separately provisioned testnet nodes, private credentials and explicit operator authorization. Do not reuse or clone a live node identity.

## Opportunity and limitations

Walking groups, employers and event organizers are potential users of sponsored campaigns. Campaign administration fees or organization plans are proposed business models; paid demand and revenue are unverified. The fitness features remain useful without sponsorship.

The testnet demonstration used controlled accounts. Independent adoption and product-market fit are unproven. Production-grade activity attestation, durable managed hosting, release signing and broader device validation remain open. A device integrity signal alone cannot establish genuine walking. See [limitations and roadmap](LIMITATIONS_AND_ROADMAP.md) and the [submission brief](JUDGE_SUBMISSION_BRIEF.md).

## Documentation

- [Judge demonstration](DEMO_REPRODUCIBILITY.md)
- [Architecture](ARCHITECTURE.md)
- [Release validation](RELEASE_CANDIDATE_RECORD.md)
- [Security and privacy](ATTESTATION_POLICY.md)
- [Public release review](PUBLIC_RELEASE_REVIEW.md)
- [Hackathon checklist](SUBMISSION_CHECKLIST.md)

Walk was developed with AI coding assistance and human review and testing. The project targets the CKB Fiber Product Hackathon.

## Notices

The root MIT notice covers the upstream Expo scaffold. No additional license is granted here for original Walk code. Font notices are in [third_party/licenses](third_party/licenses), and stock-photo attribution and rights notes are in [photo credits](website-lab/photos/CREDITS.md).