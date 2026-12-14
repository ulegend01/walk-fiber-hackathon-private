This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

---

# Walk project (read this before touching anything)

Project **Walk**: an Android-first fitness and social-challenge app (Health Connect steps, friends/communities, free and sponsor-funded challenges, optional testnet rewards over CKB Fiber). Owner: [ACCOUNT IDENTIFIER REDACTED] (founder, non-specialist; wants honest, detailed reports; never report work as done unless it is). Entered in the **Fiber Network Product Hackathon**: deadline **Fri 18 Dec 2026 23:59 UTC**, feature freeze 15 Dec, submission target 17 Dec. Full handover: `CODEX_HANDOVER.md`. Authoritative status: `WALK_CURRENT_STATE.md` (newest section wins).

## Stack and layout
- App: Expo SDK 57, React Native 0.86, TypeScript, Expo Router (`app/` routes, `src/` components, hooks, `src/api/client.ts`). `android/` is generated and git-ignored.
- API: Node 22, no framework, `node:sqlite`. `backend/src/*.mjs` (`http-server.mjs` routes, `walk-service.mjs` domain, `wallet.mjs` ledger, `campaign-*.mjs`, `analytics.mjs`, `admin*.mjs`, `site-static.mjs`). Live DB `backend/data/walk.sqlite` (git-ignored).
- Marketing website: sources in `website-lab/site/` (built by `build.cjs`), runtime copy in `backend/public/site/`. Legacy single page `backend/public/index.html` is the rollback target. Web account script `backend/public/app.js`.
- Payments: two Fiber testnet nodes on this PC (A 8227, B 8237) + CKB testnet, public via Tailscale Funnel `https://[HOSTNAME REDACTED]` -> `127.0.0.1:8787`. Admin private listener on 8788 (loopback only).

## Conventions
- Follow the Expo rules above. TypeScript strict; match surrounding style; no new dependencies without `npx expo install`.
- Backend: small ESM modules, parameterised SQL, every money movement is an immutable ledger entry inside a transaction; never edit balances directly. Add a test for every new rule.
- Copy is short, plain, honest. No "move-to-earn" framing; rewards are optional and testnet (no monetary value). Never present mock payments or internal ledger credits as Fiber transactions.
- Commit messages end with the attribution line the harness gives (Claude) or your own. Never rewrite history; create tags as checkpoints (see handover).
- Use `rm` only on explicit full paths; do not use wildcards on directories you have not listed first.

## Security and safety restrictions (all apply)
- No passwords, keys, tokens, authenticator secrets or session tokens in code, logs, chat, commits or docs. Synthetic sponsor credentials live in gitignored `backend/runtime/` files.
- No real-money, mainnet or additional live payments, no raising caps or sponsor allowances, no moving funds or activity ownership, no changing existing live campaigns or financial records. Approved testnet budget: 10 CKB gross, about 6.3 used, about 3.7 left; any further live payment needs the owner's explicit approval.
- Do not stop, restart or reconfigure the live API, Fiber nodes (never run duplicate node identities), Tailscale Funnel, `tailscale serve` config, or the unrelated process on port 8788, except via `backend/restart-api.ps1` with owner approval. Stop only processes you started, by PID. Never reboot the machine.
- Walk Admin stays loopback-only. Never expose it.
- Do not publish an app release, change the live website, deploy, buy hosting/domains/services, or migrate sensitive data without explicit owner approval. Public release stays **1.4.10 alpha 9** until told otherwise.
[PERSONAL ACTIVITY DETAILS REMOVED]
- Do not fabricate users, testers, feedback, interviews, statistics, partners or testimonials; do not count owner devices, owner feedback, owner campaigns or fixture accounts as independent users or traction; do not count download-link clicks as downloads. Do not weaken anti-fraud checks to make sync succeed. Do not alter Git history.
- Analytics must not collect passwords, tokens, keys, raw health records or unnecessary personal data.
- Use isolated fixtures (`backend/test-env/`) for anything that would otherwise create artificial production activity.

## Approved decisions
- Website design (Direction C structure, B restraint, A opening frame) is **approved and frozen**: typography, photography, colours, animation, layouts, section order, phone mockups. Any visual change, however small, needs the owner's explicit approval; ask first if a functional fix would alter the design. Walk Web (the app-like web client) is developed separately from the marketing site and must not alter the landing page.
- Primary download is the Google Drive mirror through the tracked redirect `/go/drive`; `/download/android` is the alternative. Landing "Get Walk" buttons always use `/go/drive`.
- Rewards are testnet only; verification of activity is human review (not proof of walking); wallet is custodial testnet.
- 1.4.11 (versionCode 21) is an unpublished UX candidate; do not publish.

## Testing requirements (run before saying "done")
```bash
npm test                      # 159 tests: types, domain, QR, isolation, upgrade, analytics, backend
npx tsc --noEmit              # typecheck
npx expo lint                 # 0 errors expected (about 18 warnings)
node --no-warnings backend/test-env/site-verify.mjs   # website integration, 71 isolated checks
```
Do not edit sources while an Android build runs (about 8-10 minutes). A UI change is not done until seen on a real or emulated device in a fixture environment; say plainly what you could not verify.

## Deployment procedures
- API restart: `powershell -NoProfile -File backend/restart-api.ps1` (preflight, DB snapshot, stop, start, health check, automatic rollback). Only with owner approval; briefly interrupts the service.
- Website go-live and rollback: `website-lab/DEPLOYMENT.md` (switch `WALK_SITE`, instant rollback to the legacy page).
- App release and rollback: `ROLLBACK.md` (roll forward with a higher versionCode, same signing key).
