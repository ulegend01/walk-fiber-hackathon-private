# Existing website: what must survive the redesign
Source of truth read from `backend/src/server.mjs`, `backend/src/http-server.mjs`, `backend/public/*`.

| Surface | Where it lives today | Plan |
|---|---|---|
| Home page `/` | `backend/public/index.html`, read once at API start | Replaced by the chosen marketing page. Needs an API restart to deploy (not done). |
| Web accounts and live Walk space (sign in, register, change password, challenges, communities, rewards tabs) | Section `#walk-space` in index.html, driven by `backend/public/app.js` via element ids (auth-form, workspace, tabs, challenge-list, etc.) | Move the existing markup unchanged to a new page (e.g. `/space`) served with the same `app.js`, linked from the new nav. No change to app.js or API routes. |
| Script route | `/app.js` and `/assets/walk-web.js` | Unchanged. |
| Public campaign links and QR codes | shared-link handler in http-server.mjs (public campaign cards, bot-safe previews), `/v1/public/campaigns*` | Unchanged; the new home page links to public challenges through the same list API. |
| Primary download | `/go/drive` (logs a click, 302 to the verified Drive mirror) | Every “Get Walk” button on every direction already points here. |
| Alternative download | `/download/android` (laptop-hosted 1.4.10 APK) | Kept as the secondary link; verification hash and install notes move to `/install` (a contextual page), not the hero. |
| Service status | `/health` | Linked in the footer. |
| Faucet page | `backend/public/faucet.html` | Untouched. |
| Admin | loopback-only listener | Untouched; never linked from the public site. |
| Adoption analytics / download tracking | server side: `/go/drive` click log, event ingestion | Unchanged; no third-party scripts are added. |

Not yet verified: that every `app.js` selector still resolves after the markup is moved. That check belongs to the implementation phase, after a direction is chosen.
