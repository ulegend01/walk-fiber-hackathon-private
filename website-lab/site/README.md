# Walk website: built site (preview, not deployed)
Direction: C's structure and story ("Walk with your people."), B's restraint (one accent, calm scale, serif kept out), A's full-bleed motion photograph as the opening frame.

Pages: `/` home · `/organize` · `/sponsors` · `/install` · `/space` (existing web accounts, live challenges and communities, same markup and `app.js`, unchanged).
Run preview: `node preview-server.cjs` then http://127.0.0.1:8900/ . Regenerate pages: `node build.cjs`.
The preview server proxies only the read-only public challenge list from the local API, stubs `/go/drive`, `/download/android`, `/health`, `/c/*` (so previewing never touches live analytics) and refuses every other `/v1` call. Sign-in on `/space` therefore cannot complete in preview; its markup and element ids match what `app.js` needs (all 40 ids present, no console errors).

## What is real
- Live challenge cards come from the real public API. Every "Get Walk" button points at the existing tracked `/go/drive`; "Direct download" at `/download/android`. Hash and size on /install are from WALK_CURRENT_STATE.md for 1.4.10.
- Phone screens are real app screenshots from a test account (name header cropped).
## Before this can go live (needs your approval)
1. Server change: the API serves `/` from memory and only a few routes. It needs to serve this folder (static files, clean URLs `/organize`, `/sponsors`, `/install`, `/space`, long-cache for `img/` and `fonts/`). Also a restart.
2. Replace placeholder stock photos (photos/CREDITS.md and ASSET-PLAN.md), and swap screenshots for fixture-account captures.
3. Check `/c/<id>` public campaign pages, QR codes, analytics and admin after deploy; I did not touch them.
4. Real-device check on a mid-range Android over a throttled connection.
