# Walk activity verification and Android integrity policy

Walk treats device integrity and activity authenticity as separate checks.

- **Device/app integrity** can indicate that the app package is recognized, the Android device is certified, and the operating system has an acceptable boot state.
- **Activity authenticity** asks whether the claimed steps came from a trustworthy activity source during the stated dates. A valid device verdict alone does not prove that a step record represents real movement.

## Health Connect evidence

Health Connect exposes the record origin and a recording method such as manual, actively recorded, or automatically recorded. These fields help Walk reject obvious manual-entry evidence, but recording method is metadata supplied by the writing app. It is not a cryptographic sensor attestation. Likewise, an origin identifies the data-writing package; it does not independently prove that the reported movement occurred.

The mobile Today screen reads real Health Connect aggregate totals locally. It does not upload those values as reward evidence. The shared activity endpoint requires a fresh single-use server nonce and a successful remote verifier response bound to the canonical account/date/step payload. The current sideloaded release has no configured verifier, so shared activity ingestion and reward eligibility fail closed. The app has no device attestation token provider in this build.

Android changed the attribution of native on-device step records in June 2026 to a device- and app-scoped Synthetic Package Name (SPN). Walk must not hardcode `android` or an observed SPN as trusted. Android documents `getCurrentDeviceDataSource()` for retrieving the current app's SPN on Android 14 with SDK extension 22 or later; the current React Native Health Connect package does not expose that API. Until a native bridge and a server-side policy exist, the aggregate remains local-only for rewards.

## Sideloaded hackathon build

The installed APK is sideloaded and signed with the local Android debug certificate. It has no Play-recognized version or licensing verdict and is not acceptable as a high-assurance reward client.

Google Play Integrity may still report a device verdict for a sideload, but its setup documentation says sideloaded installations can return `UNLICENSED` and `UNRECOGNIZED_VERSION`. Walk must not convert those into `LICENSED` or `PLAY_RECOGNIZED`. A testnet-only demonstration could use an owner-controlled release key plus a reviewed Android Key Attestation verifier, but that is not currently configured or implemented.

If that path is approved later, the verifier must run off-device; validate the complete certificate chain against current Google trust roots; check certificate revocation; enforce a fresh challenge, key security level, verified boot state, package/signing identity, and short-lived testnet-only allowlist; and bind the challenge to the authenticated account and canonical activity payload. Android Key Attestation establishes properties of a hardware-backed key/device. It does not certify Health Connect records or physical steps, so it cannot by itself unlock reward eligibility.

## Production policy

Production rewards require Play distribution and server verification of Play Integrity tokens, including request hash and timestamp, expected package/signing identity and version, `PLAY_RECOGNIZED`, `LICENSED`, and an approved device-integrity verdict. Walk must separately evaluate Health Connect record provenance, reject manual/unknown recording methods for rewards, avoid hardcoded device SPNs, and apply replay protection, date bounds, plausible-rate checks, account/device velocity controls, and budget limits. Higher-value rewards need stronger independent activity evidence.

Play Integrity is an app/device integrity signal, not a proof of steps. No single client-supplied step total, Health Connect field, debug/release signature, or hardware key attestation should be treated as proof of physical activity.

## Current verified boundary

- Local Today screen: real Health Connect aggregate read on the Xiaomi was confirmed by the user; no step count was retained in logs.
- Shared activity submission: unavailable because the remote verifier and token provider are not configured.
- Reward eligibility and payout: remain locked without accepted shared activity; no synthetic activity or mock receipt is evidence of a real payout.
- Testnet sponsor funding: separately authorized, capped at 1 CKB total, and does not imply reward claims can pass the activity policy.
- Production distribution: no release signing key, Play project, or production verifier is configured.
