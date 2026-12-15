# Website baseline reconciliation — 15 December 2026

The authoritative source at Claude's `5631c9b` passes 74 isolated checks. The older isolated release checkout used the 71-check baseline. The three added checks cover gzip, Brotli preference and uncompressed images; the corresponding change is server compression in `backend/src/site-static.mjs`. No visual layout change was made.

The sanitized copy now includes the approved compression handler, the three checks, the `WALK_SITE` launcher setting and deployment notes. The original deployed source and website were not changed during reconciliation. The app source is unaffected by these server changes.

Three public-site screenshot assets (`home.jpg`, `activity.jpg`, `challenges.jpg`) were excluded from the sanitized history because they contain activity figures. Their copies under `website-lab/shots` were also excluded. The sanitized suite currently passes 73 of 74 checks; the missing `home.jpg` causes the asset check to fail. The other two missing images are also referenced by the site. The screenshot capture helper was excluded because it deletes its input. The sanitized checkout needs owner-approved, privacy-safe equivalents of these assets before it can reproduce the complete website. Do not restore private screenshots to the sanitized history. The approved live design remains untouched.
