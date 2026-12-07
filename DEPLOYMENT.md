# Walk reproducible deployment

## Architecture

Deploy the HTTPS API on the same private host or private network as the receiving Fiber node. Expose only ports 80/443 through the reverse proxy. Keep Fiber RPC (`8237`) bound to loopback and never publish it, proxy it, or include its address in the mobile app.

```text
Internet → Caddy :443 → Walk API 127.0.0.1:8787 → Fiber RPC 127.0.0.1:8237
                                      ↓
                              persistent SQLite volume
```

## Temporary hackathon preview

The current product preview is served at `https://comparative-dubai-trademarks-trustees.trycloudflare.com`. The same HTTPS hostname serves the backend API and the public landing page. It is a Cloudflare Quick Tunnel, so the hostname is temporary and can change after a tunnel restart; it is not a stable production deployment. The installed APK has this preview API URL embedded. Shared sign-in and challenge calls work only while this computer, the Walk API, and the tunnel are running.

The API listens on `127.0.0.1:8787` with `WALK_REQUIRE_HTTPS=true`. Fiber RPC endpoints remain on `127.0.0.1:8227` and `127.0.0.1:8237`; the tunnel forwards only to the Walk API. Current public checks returned 200 for `/` and `/health`, 401 for unauthenticated `/v1/me`, and local plain HTTP returned 426 for `/v1/me`.

On Windows, `backend/register-demo-tasks.ps1` registers hidden, current-user logon tasks named `WalkDemoApi` and `WalkDemoTunnel`. They call `backend/start-demo-service.mjs`, which starts only a missing service and keeps child processes independent of the registration command. The API uses the existing `backend/data/walk.sqlite` and binds only to loopback. Re-running the script repairs the Walk-owned task actions and checks both services. If a tunnel restart assigns a different Quick Tunnel hostname, read it from `backend/runtime/walk-tunnel-task.log`, rebuild and reinstall the APK with that URL, and verify `/health` before distribution. Fiber RPC remains private on loopback. Keep this computer and network online while the preview is in use.

The current APK is signed with the local Android debug certificate. It is for the hackathon preview and direct testing. Do not treat its signing identity as the dedicated sideload attestation identity or a Play Store release key. Shared activity ingestion remains fail-closed until the attestation verifier is provisioned.

## Required host configuration

1. Use a dedicated unprivileged `walk` operating-system account and Node 22 LTS.
2. Copy the committed source at a pinned Git commit. Run `npm ci --omit=dev`.
3. Create a writable data directory outside the checkout and set `WALK_DATABASE_PATH` to it.
4. Store `WALK_ATTESTATION_API_KEY` and verifier credentials in the host secret manager or a root-readable systemd environment file. Never put them in Git or the APK.
5. Set `WALK_API_HOST=127.0.0.1`, `WALK_API_PORT=8787`, and `WALK_FIBER_RPC_URL=http://127.0.0.1:8237/`.
6. Set exact HTTPS origins in `WALK_ALLOWED_ORIGINS`; do not use `*`.
7. Run `npm test`, start `npm run backend:start` under systemd, and confirm `/health` before enabling Caddy.
8. Configure Caddy with the public API hostname and `reverse_proxy 127.0.0.1:8787`. Caddy obtains and renews TLS certificates automatically.
9. Back up the SQLite database with filesystem permissions that exclude other users. Do not back up Fiber keys with application data.
10. Build the APK with `EXPO_PUBLIC_WALK_API_URL=https://api.example.com`, then verify its signature, embedded bundle, permissions, and SHA-256 as recorded in `DEVLOG.md`.

For a Windows arm64 release build, set `NODE_ENV=production`, `EXPO_PUBLIC_WALK_API_URL` to the chosen HTTPS API URL, and `GRADLE_USER_HOME` to a short writable path such as `C:\Users\[LOCAL USER PATH REDACTED]\g`; run `npx expo prebuild --platform android --no-install`, then `android\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a`. Copy `android\app\build\outputs\apk\release\app-release.apk` only after Gradle exits successfully. Run `apksigner verify --verbose` and `aapt dump badging` on the copied artifact. Keep the private signing key outside the checkout and record the artifact hash.

## Release gates

- HTTPS health check and authentication smoke test pass.
- Both Fiber RPC and P2P exposure are checked from an external network; RPC must be unreachable.
- Production attestation verifier passes a real device and rejects replay, wrong package, wrong signing certificate, stale token, modified payload, and untrusted device verdicts.
- Multi-account invitation, leaderboard, eligibility, duplicate-claim, budget-exhaustion, payout retry, and receipt tests pass.
- A protected release signing key replaces the debug certificate.

Railway CLI is installed locally but no Railway account is authenticated. Railway would also not reach the loopback Fiber RPC on this computer, so deploying only the API there would break sponsor funding. Use a co-located VPS or a private network connection; public deployment requires host/domain credentials and explicit deployment authorization.
