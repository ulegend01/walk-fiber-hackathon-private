# Website baseline reconciliation

Claude's approved source at 5631c9b passed 74 isolated checks. The earlier 71-check baseline lacked the three compression checks covering gzip, Brotli preference and uncompressed images. The sanitized copy includes the approved server compression handler and those checks.

The sanitized verification suite now passes 74 of 74 checks. The three excluded private screenshots were replaced with privacy-safe captures from an isolated demonstration account. See WALK_DEMO_CAPTURE_PROVENANCE.md. No live website or approved layout was changed.