# Sanitization record

This is a separate, local-only judge copy. The authoritative checkout and its history, branches, tags, and working tree were not rewritten or replaced. No Git remote is configured and nothing has been uploaded.

## Preserved history

- This copy now has 250 commits, three branches, and 27 tags (30 refs total): 247 rewritten historical commits plus three sanitized documentation commits. The historical author/committer identities are normalized; documentation commits use a project-neutral release-validation identity. Original historical commit and tag dates and ref names are preserved. Commit IDs necessarily differ after redaction.
- The release source's `app` tree is byte-for-byte equivalent to the sanitized branch `app` tree: `f4936af2f81396f9760c9828fd9c2d2227a10b0a`. The sanitized checkout includes the 1.4.11 package version and metadata.
- The rewritten history has no unreachable objects after cleanup. The original repository remains authoritative for exact pre-sanitization IDs and the mapping to rewritten commits. Do not push this copy until the owner approves the destination and exact refs.

## Sanitization performed

- Removed personal screen captures and private account/activity reports from the copied history.
- Replaced local Windows account-path text in historical test scripts and removed an obsolete APK containing that local build path.
- Kept application/backend source, public product imagery, public technical references, and the documented payment hash needed to reconcile the genuine testnet payout.
- Excluded database files, runtime environment files, Fiber node state, signing secrets, personal account-level analytics, and private activity screenshots from the judge repository.

## Scans and remaining review

- A Gitleaks 8.30.1 scan of the rewritten 247-commit history and then-current directory reported four `generic-api-key` matches, all fixed fixture credentials in isolated `backend/test-env/site-verify.mjs`. They are used with disposable test accounts, not production credentials. The isolated API suite reports 71 passing checks. The final consolidated documentation was separately checked for high-confidence token, private-key, local-path, and screenshot-name patterns; no matches were found.
- Binary inventory of the final source history found no APK, SQLite database, signing keystore, private-key file, or account-level adoption report. Public product imagery and web-font assets remain.
- The obsolete 1.4.2 APK and two historical local-path test-script blobs were removed from every reachable ref. The development source, tag names, branches, commit count and dates remain represented; commit IDs changed due to redaction.

This is a privacy reduction, not a certification that the copy is fit for public release. The proposed hosting target is private; final owner review and approval of the exact destination and refs are still required. Re-run the secret scanner before any upload and review the test-fixture findings.
