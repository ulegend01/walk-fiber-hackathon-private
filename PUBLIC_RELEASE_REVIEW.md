# Public release review

The release copy was synchronized from the approved product changes while preserving the original development repository. The three sanitized branches and 27 tags retain their existing history. The release commit adds the current public links, 1.4.11 metadata and the reviewed Cloudflare Pages tooling. No production deployment, financial transaction or service restart is part of this release.

## Security review

- Scanned reachable Git objects and binary assets, including historical images, using Gitleaks 8.30.1 and targeted patterns for keys, tokens, local paths, sensitive file types and personal identifiers.
- Four historical Gitleaks generic-key findings occur in an isolated website verification harness. They are synthetic fixture values used with disposable accounts and mock Fiber. A read-only comparison against production password hashes found no matches.
- Reviewed binary image contact sheets and checked historical text against existing account identifiers. No matching account email was found. Two substring matches were ordinary English words used in code or documentation.
- Reviewed GitHub repository surfaces for releases, issues, pull requests, Actions runs and artifacts, workflows, deployments, Pages and contents. The public code includes intentionally public product links and testnet payment identifiers.
- Excluded production databases, raw activity records, wallet and node keys, signing material, recovery archives and runtime configuration. Test fixtures are synthetic and must never be used to authenticate production users.

This review reduces exposure risk and cannot guarantee that every possible secret or personal detail has been identified. Operators should report suspected exposure privately and rotate any affected credentials. No live credentials belong in this repository.

## Evidence and limits

[Fiber evidence](FIBER_EVIDENCE_SUMMARY.md) records the reconciled direct testnet payment. Raw node RPC payloads and private activity evidence are deliberately withheld. Internal ledger reservations and credits are distinguished from external Fiber transfers.

[Release validation](RELEASE_CANDIDATE_RECORD.md) records the Android candidate and device checks. The APK is distributed separately through the public product site. Debug signing, testnet-only rewards, dependence on the operator-hosted API and incomplete production activity attestation remain limitations.