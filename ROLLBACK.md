# Rollback procedure

## Why keeping the old APK is not enough
Android refuses to install an APK whose versionCode is lower than the installed one (`INSTALL_FAILED_VERSION_DOWNGRADE`). Phones already on 1.4.7 (versionCode 17) cannot be moved back to 1.4.6 (16) without uninstalling, which deletes their local history. So the real rollback for the app is **roll forward**.

## App: roll forward
1. `git checkout -b hotfix/rollback-1.4.7 checkpoint-release-1.4.6`
2. In `app.json` set version `1.4.8` (the rolled-back content, labelled as a new release) and **versionCode 18 or higher**. Mirror the same values in the generated `android/app/build.gradle`.
3. Build with the usual release script, sign with the same keystore (certificate SHA-256 `fac61745…3b9c`; a different key would also be refused as an update).
4. Run the acceptance checks (install over 1.4.7, open, sign in, Activity, a challenge).
5. Point `androidApkPath` in `backend/src/server.mjs` and the version, size and checksum in `backend/public/index.html` at the new file; run `backend/restart-api.ps1`; re-download and compare the hash.

## Public download only (new installers)
If only the download must change quickly: repoint `androidApkPath` and `index.html` to `artifacts/Walk-1.4.6-arm64.apk` and restart. New installers get 1.4.6; existing 1.4.7 phones are unaffected but cannot be downgraded.

## Backend
No database schema change shipped in 1.4.7 (the `cover` column came in 1.4.6 and is nullable). Backend rollback = `git checkout checkpoint-release-1.4.6 -- backend/src backend/public` then `backend/restart-api.ps1` (it snapshots the database first). The public campaign API and `/c/<id>` page revert with it; 1.4.7 apps would then show the old "unavailable" screen for signed-out people but keep working otherwise. Never restore an old database snapshot over live data without checking the ledger first (it holds real testnet balances).
