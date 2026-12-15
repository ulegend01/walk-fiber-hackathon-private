# Sanitized repository review

This separate copy preserves the original repository and its working tree. The sanitized history retains three branches and 27 tags. Historical commit IDs changed during sanitization, while author and committer dates were retained.

The original Alpha 1 commit used by the upgrade test was mapped to its sanitized counterpart. The historical session, database and API client blobs were checked byte for byte against the original. The regression test continues to exercise the original migration logic.

The private screenshots and runtime data are excluded. Three replacement JPEGs are isolated demonstration-account captures with no seeded activity or payments. See WALK_DEMO_CAPTURE_PROVENANCE.md.

The all-ref history scan found no local user paths, personal email patterns, private-key markers or JWTs in the scanned blobs. Gitleaks reported four generic-key matches in the historical isolated website verification harness. These are fixed synthetic fixture credentials paired with reserved .invalid addresses. They are not live credentials. APKs, databases, signing stores and private keys are excluded.

The private GitHub repository was created empty. No source has been pushed. Owner approval is required before uploading the sanitized branches and tags.