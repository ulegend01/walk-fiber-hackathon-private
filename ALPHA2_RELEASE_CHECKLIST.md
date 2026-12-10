# Alpha 2 release checklist (status 2026-12-10)

Public Alpha 1 stays available as the recoverable release. Nothing below publishes anything.

| Gate | Status | Evidence |
|---|---|---|
| Full automated suite | Passing | backend 77/77, domain and QR tests, tsc and lint clean (last run before this commit) |
| Account isolation | Partial | Server isolation tests pass; client guard drops stale reads centrally and is unit-tested; slow/failed/rapid-switch behaviour is NOT device-tested |
| Challenge lifecycle consistency | Auto-tested; partly device-tested by owner | one status model for list, filters and detail |
| Campaign accounting and allocation | Auto-tested (mock Fiber) | claims-regression suite, fixtures test |
| Fresh install | NOT done | needs a clean device or emulator |
| Upgrade over Alpha 1 | NOT done | Candidates upgrade each other; Alpha 1 to Alpha 2 not tested |
| Health Connect requirements | Unchanged from Alpha 1 | no new permissions |
| Ordinary-user access (no wallet, no sponsor tools) | Auto-tested server-side; owner saw sponsor buttons only on the sponsor account | |
| APK signature | Debug key (alpha), consistent across candidates | cert SHA-256 fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c |
| Full checksum | Candidate 7 SHA-256 74c613bceb4745d4f9fc1a08909e16caa85504e91001d778d004de0ec6cda29a | installed APK md5 equals the artifact |
| Embedded endpoint | https://[HOSTNAME REDACTED] present; no loopback fixture endpoint in release bundle | grep of the bundle |
| Secrets scan of tracked files | Clean (pattern scan) | not a substitute for review |
| Release notes | Todo | |
| Independent testers | NOT started (owner recruits) | `TESTER_FEEDBACK.md` |

Decision for the owner: publish candidate 7 (or a successor) as Alpha 2 only after fresh-install and upgrade tests and a first round of independent feedback.
