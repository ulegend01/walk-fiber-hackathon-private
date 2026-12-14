# Sanitized repository preparation

This is a separate judge-ready copy. The original checkout, its refs, history and working tree remain intact. No GitHub remote or external upload is configured.

## What changed in this copy

- Preserved all 246 commits, 30 refs, all 27 tag names and the existing product branches. Author/committer and annotated-tag identities were normalized to a generic contributor; commit and tag dates were preserved. The six annotated tag messages were retained. No signed tags were present.
- Rewrote the copied history to remove the tracked personal screen captures (PNG/JPG captures named for Home, Activity, Challenges, Community and Profile) and detailed reports containing private account and activity records. The removed payout report is replaced by the evidence summary in `FIBER_EVIDENCE_SUMMARY.md`.
- Replaced nine current account identifiers in Markdown history, email addresses, a device serial, local user-path text and a private host name. Personal step totals and record counts were redacted. The underlying account database was queried read-only and was not copied into this repository.
- Kept product source, release tags, transaction hash evidence and public product imagery. No production credentials or private keys were found in tracked files or the tracked APK scan. Test fixture credentials are isolated synthetic values and are not production accounts.
- Verified the rewritten copy has the same ref names, commit count and commit dates as the source mirror; all 27 tags remain, the personal screenshot and private-report paths are absent, and Git reports no unreachable objects.

History rewriting changes commit IDs in this sanitized copy. The original repository is the authoritative unmodified history. The sanitized bare repository and working tree are local only; publish or push only after the owner approves the exact destination and refs.

## Scan scope and remaining review

The scan covers reachable Git history, tracked binary assets, and text extracted from the tracked APK. High-confidence credential patterns were checked without opening ignored runtime secrets. The old APK is debug-signed; no signing private key is tracked. Run a final dedicated secret scanner immediately before any GitHub upload. This copy is prepared for a private judge repository, not a public repository.