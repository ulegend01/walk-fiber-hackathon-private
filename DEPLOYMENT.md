# Walk reproducible deployment

## Architecture

Deploy the HTTPS API on the same private host or private network as the receiving Fiber node. Expose only the Walk HTTPS route. Keep Fiber RPC (`8237`) bound to loopback and never publish it, proxy it, or include its address in the mobile app.

```text
Internet → HTTPS edge → Walk API 127.0.0.1:8787 → Fiber RPC 127.0.0.1:8237
                                      ↓
                              persistent SQLite volume
```

## Current hackathon preview status

As of 2026-12-08, the stable preview is `https://[HOSTNAME REDACTED]`. Tailscale Funnel maps HTTPS `/` to `http://127.0.0.1:8787`; external checks returned HTTP 200 for `/` and `/health`, and HTTP 401 for unauthenticated `/v1/me` and `/v1/challenges`. Keep the Windows host and network online. This is a locally hosted hackathon preview, not production hosting.

The Walk API uses the persistent `backend/data/walk.sqlite` database and binds only to `127.0.0.1:8787` with `WALK_REQUIRE_HTTPS=true`. Fiber RPC endpoints `127.0.0.1:8227` and `127.0.0.1:8237` remain private and are not proxied. Tailscale runs as an automatic Windows service. `WalkDemoApi` starts the API as the limited interactive user at Windows logon; no reboot test has been performed. The obsolete `WalkDemoTunnel` Quick Tunnel task remains disabled.

The Tailscale visual policy grants the `funnel` node attribute to the signed-in owner account because the policy editor offers no per-device selector for this user-owned node. This does not edit the existing grants or SSH rules. The public Funnel route is configured only on the Windows PC and points only to the Walk API; the account-level policy scope means other devices owned by this account also receive the attribute.

## Stable domain-free HTTPS preview

For a no-domain hackathon preview, use Tailscale Funnel to proxy a stable `machine.tailnet.ts.net` HTTPS hostname to the local Walk API. This is a locally hosted preview, not a production service: the PC and network must remain online. Funnel is subject to Tailscale plan eligibility, beta status, and bandwidth limits; verify the current plan terms before using it for a commercial or public production service.

1. Sign in to the Tailscale Windows client and confirm the PC appears online in the tailnet. Enable MagicDNS and HTTPS certificates for the tailnet.
2. In Admin Console → Access controls, use the visual policy editor's **Node attributes** tab to grant the `funnel` attribute. Prefer a tag for a dedicated device when the tailnet's existing SSH rules and ownership model support it. For this user-owned Windows node, the approved rule targets the owner account; it leaves the existing grants and SSH rules unchanged, but grants this capability to other nodes owned by that account too.
3. After the API health check passes, configure `tailscale funnel --bg 8787`. This maps HTTPS to `http://127.0.0.1:8787` and persists in Tailscale independently of a terminal session. Keep Fiber RPC loopback-only.
4. Check `tailscale funnel status`, then verify the public HTTPS hostname returns 200 for `/` and `/health` and 401 for unauthenticated `/v1/me`. Do not publish Fiber RPC ports 8227 or 8237.
5. For the current host, build once with `EXPO_PUBLIC_WALK_API_URL=https://[HOSTNAME REDACTED]`, force the Android Metro bundle to refresh, install with `adb install -r`, and verify the hostname inside the APK. Tailscale route restarts retain the hostname, so service restarts do not require an APK rebuild.

Official setup references: [Funnel](https://tailscale.com/docs/features/tailscale-funnel), [visual policy editor](https://tailscale.com/docs/reference/visual-editor), [pricing](https://tailscale.com/pricing). The Funnel route is active at `https://[HOSTNAME REDACTED]/` and proxies only port 8787.

## Stable HTTPS hostname with a controlled domain

For a production service, use a properly managed host and TLS endpoint. A locally managed named Cloudflare Tunnel is another option when attached to a domain you control and a suitable hosting account; it is not configured on this computer.

1. In a user-authorized Cloudflare session, run `cloudflared tunnel login`, select the domain, create a tunnel such as `walk-api`, and route a dedicated hostname such as `api.walk.example.com` to it with `cloudflared tunnel route dns walk-api api.walk.example.com`.
2. Keep the generated tunnel credential JSON and `config.yml` under `%USERPROFILE%\.cloudflared`; never put them in the checkout. The config must route that hostname only to `http://127.0.0.1:8787`, use the tunnel credential file, and finish with an `http_status:404` catch-all.
3. After verifying the config and DNS, write the non-secret tunnel name, external config path, and hostname to ignored `backend/runtime/cloudflare-tunnel.json`. The persistent launcher detects this file and runs `cloudflared tunnel --config <path> run <name>` at logon. It does not store or log credentials.
4. Confirm the named tunnel serves `/health` with HTTP 200 and authenticated API routes remain protected. Rebuild the APK once with `EXPO_PUBLIC_WALK_API_URL=https://api.walk.example.com`. Later tunnel process restarts retain that hostname, so APK rebuilding is not needed.

No Cloudflare credentials or controlled domain are configured on this computer. Do not switch the installed app to a named Cloudflare URL until the owner supplies a controlled domain and completes authorization.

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

For a Windows arm64 build on this host, run from the project root:

```powershell
$env:NODE_ENV = 'production'
$env:EXPO_PUBLIC_WALK_API_URL = 'https://[HOSTNAME REDACTED]'
$env:GRADLE_USER_HOME = 'C:\Users\[LOCAL USER PATH REDACTED]\g'
Push-Location android
try {
  .\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --rerun-tasks
  if ($LASTEXITCODE -ne 0) { throw 'Gradle build failed' }
  Copy-Item app\build\outputs\apk\release\app-release.apk ..\artifacts\Walk-1.2.0-arm64-funnel.apk -Force
} finally { Pop-Location }
adb install -r artifacts\Walk-1.2.0-arm64-funnel.apk
Get-FileHash -Algorithm SHA256 artifacts\Walk-1.2.0-arm64-funnel.apk
```

The current artifact uses the existing local debug signing certificate for sideload compatibility, not a production distribution key. Run `apksigner verify --verbose` and `aapt dump badging` before installing. Keep any production signing key outside the checkout and record the artifact hash.

## Release gates

- HTTPS health check and authentication smoke test pass.
- Both Fiber RPC and P2P exposure are checked from an external network; RPC must be unreachable.
- Production attestation verifier passes a real device and rejects replay, wrong package, wrong signing certificate, stale token, modified payload, and untrusted device verdicts.
- Multi-account invitation, leaderboard, eligibility, duplicate-claim, budget-exhaustion, payout retry, and receipt tests pass.
- A protected release signing key replaces the debug certificate.

Railway CLI is installed locally but no Railway account is authenticated. Railway would also not reach the loopback Fiber RPC on this computer, so deploying only the API there would break sponsor funding. Use a co-located VPS or a private network connection; public deployment requires host/domain credentials and explicit deployment authorization.
