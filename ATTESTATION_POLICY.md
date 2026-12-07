# Walk Android activity-attestation policy

Walk uses server-side reward eligibility. Health Connect is the activity source, but Health Connect data alone is not proof that the reporting app and device are trustworthy. The backend therefore accepts shared reward activity only after a fresh server nonce is bound to the submitted activity and a device/app attestation verdict.

## Hackathon sideload demonstration

Google Play Integrity normally reports a sideloaded APK as unlicensed and its app version as unrecognized because it was not acquired from Google Play. Walk must not pretend that such a verdict is `PLAY_RECOGNIZED`.

For the controlled testnet demonstration, the acceptable policy is:

1. The APK is signed with a dedicated, protected Walk demonstration release key—not the Android debug certificate.
2. The backend allowlists the package name, version code, and SHA-256 signing-certificate digest for that exact demonstration build.
3. A fresh server nonce and canonical activity payload hash are included in the attestation challenge.
4. The device must provide a hardware-backed Android Key Attestation certificate chain rooted in an approved Google hardware-attestation root, with a locked/verified boot state and no debug-only key authorization.
5. The backend verifies the complete certificate chain, revocation status, challenge, package/signing identity, security level, boot state, timestamp, and single-use nonce before accepting activity.
6. The allowlist is scoped to CKB testnet rewards, a short expiry window, named test devices, and small capped budgets. It is never enabled by an environment flag exposed to the mobile client.

This policy supports a truthful sideload demonstration without treating the build as Play-recognized. It does not claim the same anti-abuse coverage as Play-distributed production software.

## Production rewards

Production requires Google Play distribution and Play Integrity standard requests. The server must verify:

- request package name, request hash, timestamp, and automatic replay protection;
- `PLAY_RECOGNIZED` application integrity and the expected signing certificate/version;
- `LICENSED` account entitlement;
- `MEETS_DEVICE_INTEGRITY` at minimum, with stronger verdicts for higher-value rewards;
- a request hash derived from the server nonce, authenticated user, canonical activity dates/steps, and challenge context;
- rate limits, risk scoring, device/account velocity, and reward-budget caps.

The production verifier fails closed. Demonstration allowlists cannot authorize mainnet or production rewards, and production policy cannot be downgraded remotely by a client.

## Current implementation boundary

The backend already enforces single-use nonces, canonical payload hashing, Health Connect-only source labels, and fail-closed remote verification. The native attestation module and remote verifier credentials are not yet configured because they require a Google Cloud/Play project and a protected release-signing identity. Until those are supplied, shared activity ingestion and reward eligibility remain locked.
