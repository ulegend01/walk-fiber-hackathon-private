# Sanitized repository scan summary

Scope: the rewritten 247-commit history, the current 248-commit sanitized branch (including one documentation commit), 1,384 unique tracked blobs (34,325,207 bytes), binary assets, and the final judge-facing documents.

- The recorded Gitleaks 8.30.1 history and directory scans found four `generic-api-key` matches, all fixed fixture credentials in isolated `backend/test-env/site-verify.mjs`. They are only used with disposable local test accounts; they are not production credentials. The isolated API suite reports 71 passing checks.
- No high-confidence private-key PEM blocks, GitHub/AWS/Google/Slack tokens, local `HomePC` path strings, or personal clipboard screenshots were found in the rewritten history. Final judge-facing document edits were separately checked for these patterns.
- Binary inventory: 12 PNG, 20 WEBP and 5 WOFF2 product assets. No APK, SQLite database, signing keystore, private-key file or account-level adoption report is present in reachable history.
- The obsolete 1.4.2 APK and two historical local-path test-script blobs were removed from every reachable ref. Branches and tag names and historical commit/tag dates remain represented; commit IDs changed due to redaction.

This is an automated and manual review, not a guarantee that the copy is fit for public release. Private GitHub hosting is the proposed strategy; final owner review and approval of the exact destination and refs are still required. The test-fixture findings should be re-evaluated before any publication.
