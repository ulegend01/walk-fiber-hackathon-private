# Walk private-backup readiness

Prepared on 2026-12-07 (Africa/Lagos). This file records what is safe to back up; it is not authorization to publish or upload the repository.

## Secret and sensitive-data review

- Scanned tracked and untracked project source while excluding dependencies, generated Android/Gradle output, and Git internals.
- No private keys, encrypted Fiber key files, wallet files, seed phrases, bearer tokens, production credentials, signing keystores, or exported health databases were found.
- The only credential-like source values are a deliberately fake test password and documentation that names an environment-variable key without providing its value.
- Git history contains one initial commit and no matching sensitive file content. No Git remote is configured.
- `backend/data/`, `.env`, local environment files, Android keystores, PEM files, and generated native/build directories are ignored.
- Genuine Fiber evidence contains public testnet identifiers only: node/channel IDs, transaction/outpoint, payment hash, statuses, and balance changes. It contains no payment preimage or private material.

`gitleaks` is not installed, so the review used repository-wide filename/content patterns plus Git-history scans. Repeat the scan with a dedicated secret scanner before any remote upload if one becomes available.

## Upload gate

Do not create a remote repository, add a remote, push, or upload an archive until the owner explicitly approves a **private** GitHub backup. Re-run the secret scan immediately before that action.

## Deployment boundary

The mobile application contains only the public API base URL. Fiber RPC, payout authority, attestation credentials, and signing material belong on the backend host or its secret manager and must never be bundled into the APK.
