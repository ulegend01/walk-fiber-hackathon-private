# Pre-deployment verification (isolated; synthetic data; live API, database and analytics untouched)
Run: `node --no-warnings backend/test-env/site-verify.mjs` -> **71 passed, 0 failed** (full list in VERIFY-RESULTS.txt). Existing suite: `npm test` -> 159/159.

| Requirement | Result | How |
|---|---|---|
| New challenge reflected automatically | PASS | created via API, appears in public list; page re-polls every 60 s |
| Amended challenge | PASS | title amended through `/v1/campaigns/<id>/amend`, list and `/c/<id>` show it |
| Expired | PASS | clock moved past end date: state leaves open/upcoming; page also drops by date every tick |
| Completed / full | PASS (found and fixed a bug) | the API still lists them; my first site loader showed them under "Open challenges you can join" (live data had a completed and a full one). Now only open and upcoming are shown. |
| Cancelled / closed | PASS | cancelled via API, vanishes; closed fixtures absent |
| Private never public | PASS | unlisted, development-only, community and unfunded challenges absent from list. Note: unlisted challenges stay reachable by direct link (existing design, used for sharing). |
| Backend outage | PASS (browser, real page, stubbed fetch) | last list kept, re-filtered by date; after 15 min without success replaced by the existing "could not be loaded" note; recovers on next success |
| Public links and QR | PASS | `/c/<id>` renders with QR, human views counted, link-preview bots not counted, unknown id 404 |
| Web registration and sign-in | PASS (API and real UI) | register, wrong password refused, login, session, password change, tabs; password in a URL rejected |
| Drive redirect | PASS | 302 to the Drive mirror, counted once as a click, HEAD not counted |
| Alternative download | PASS | full file byte-identical, resumable 206 range, counted, visitor stored as salted hash |
| Adoption analytics | PASS | click, download and public-view counters and metrics function |
| API and admin regressions | PASS | `/health`, 401 without login, admin hidden from tunnel traffic (404), admin API needs login on loopback; 159/159 existing tests |
| Path traversal / source leakage | PASS | encoded dot-segments, build scripts and README not served |
| Security headers | PASS | page CSP same-origin only; nosniff on assets |
| Rollback | Prepared | DEPLOYMENT.md (switch-off in about 1 minute, file restore from tag, offline ZIP) |

## NOT done
- **Physical Android phone:** no phone was connected (`adb devices` empty). Pending: reconnect one and I will serve the isolated build over `adb reverse` and test in Chrome (layout, touch, speed on mobile data after deployment).
- Not tested on the real public URL (not deployed). Not tested on a throttled network or with a screen reader.
- Real-world sign-in on the public site depends on the same API code tested here; verify after deployment.
