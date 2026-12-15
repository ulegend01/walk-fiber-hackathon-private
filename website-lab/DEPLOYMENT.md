# Production deployment of the approved website (prepared, NOT executed)

## What changes in production
1. `backend/src/site-static.mjs` (new) and 2 lines in `http-server.mjs` plus 1 in `server.mjs`: the API can serve a folder of static files. **It does nothing unless the API starts with `WALK_SITE=on`.** Until then the live site is the old single page.
2. `backend/public/site/` (built output, copied by `node website-lab/site/publish-local.cjs`). Inert until `WALK_SITE=on`.
3. Existing routes are untouched and still win where they overlap: `/v1/*`, `/go/drive`, `/download/android`, `/c/<id>`, `/health`, `/admin*`, `/img/<name>.png`, `/app.js`, `/assets/walk-web.js`.
4. New public URLs: `/`, `/organize`, `/sponsors`, `/install`, `/space`, `/site.css`, `/site.js`, `/legacy.css`, `/fonts/*.woff2`, `/img/*.webp|jpg`. New pages use CSP `style-src 'self' 'unsafe-inline'` (the old page could not load a stylesheet file); scripts remain same-origin only.

## Steps (after your approval)
1. `node website-lab/site/publish-local.cjs`
2. Add `WALK_SITE: 'on',` to the `serviceEnvironment` list in `backend/start-demo-service.mjs` (the scheduled task `WalkDemoApi` and `restart-api.ps1` start the API through it; its environment is a whitelist, so an exported variable is ignored).
3. `powershell -NoProfile -File backend\restart-api.ps1` (the existing safe restart: preflight, DB snapshot, stop, start, health check, automatic rollback of policy if unhealthy). Brief interruption of the API.
4. Smoke test the public URL read-only (use HEAD so analytics are not touched): `/`, `/organize`, `/sponsors`, `/install`, `/space`, `/go/drive`, `/download/android`, `/health`, one `/c/<id>`.
5. Open the site on the phone over mobile data.

## Rollback (any of these, fastest first)
- **A. Switch off (about 1 minute):** remove that `WALK_SITE` line from `start-demo-service.mjs`, run `restart-api.ps1`. The previous single-page site (`backend/public/index.html`, unchanged) is served again immediately. Nothing else changed.
- **B. Restore the approved files:** `git checkout website-approved-2026-12-14 -- website-lab/site`, then `node website-lab/site/publish-local.cjs` (no restart needed: files are read per request). Note this tag holds the approved design with the original once-per-visit challenge loader; the verified loader fix is in later commits.
- **C. Offline copy:** `Walk-Website-Approved-Backup.zip` in Downloads (with SHA-256 manifest).
- Code rollback if ever needed: `git revert` the integration commit; the API behaves exactly as before.

## Verified before deployment (isolated, synthetic data)
See `VERIFICATION.md`. Reproduce: `node --no-warnings backend/test-env/site-verify.mjs`.

## Deployed 2026-12-14
WALK_SITE enabled in backend/start-demo-service.mjs, API restarted with restart-api.ps1 (healthy). Public HTTPS verified; physical-phone check done on the owner phone (Chrome, isolated build then the public URL). Rollback: remove the WALK_SITE line and run restart-api.ps1.
