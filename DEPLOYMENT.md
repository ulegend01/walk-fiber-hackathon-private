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

The Walk API uses the persistent `backend/data/walk.sqlite` database and binds only to `127.0.0.1:8787` with `WALK_REQUIRE_HTTPS=true`. Fiber RPC endpoints `127.0.0.1:8227` and `127.0.0.1:8237` remain private and are not proxied. Tailscale runs as an automatic Windows service and its Funnel route persists through client/network reconnection. `WalkDemoApi` starts the limited-user launcher at logon and checks API health every minute; it can relaunch an exited API process while that user session is active. The task is allowed to start and continue on battery. The Fiber recovery supervisor is also a hidden limited-user logon task; it reattaches to the existing Node A and Node B processes and relaunches only a process that has exited, using that node's existing directory. This host has not been rebooted or had a service crash induced to exercise recovery, to avoid putting the live Fiber channel at risk. The obsolete `WalkDemoTunnel` Quick Tunnel task remains disabled.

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

Testnet reward operations must use the official HTTPS CKB testnet RPC and match the hardcoded testnet genesis hash against the local Fiber node's `node_info.chain_hash`. The sponsor grant provisioner is limited to one registered account and 1 CKB total. The single real account is now host-authorized for testnet sponsorship, and one 1 CKB funded challenge is active in the persistent database. A payout send is never automatically repeated after an ambiguous RPC result; the internal worker only queries the same payment hash to reconcile it.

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
- Multi-account invitation, leaderboard, eligibility, duplicate-claim, budget-exhaustion, no-double-send, and receipt-validation tests pass.
- A protected release signing key replaces the debug certificate.

Railway CLI is installed locally but no Railway account is authenticated. Railway would also not reach the loopback Fiber RPC on this computer, so deploying only the API there would break sponsor funding. Use a co-located VPS or a private network connection; public deployment requires host/domain credentials and explicit deployment authorization.

## Verified integration checkpoint (2026-12-08)

- `Walk-1.2.1-arm64-funnel.apk` was built and installed with `adb install -r`. SHA-256: `53C4C2362639360F377A8B738CB2D3FD424AB0F837DAE7741DD24DB5818BA710`. The Xiaomi reports version 1.2.1/code 4, retains its original first-install time, and retains Health Connect `READ_STEPS` permission. The release includes its production JavaScript bundle and targets the stable Funnel hostname.
- A local SQLite snapshot was created at `backend/runtime/walk-before-restart-20261208.sqlite` before restarting the API. The service received SIGTERM, exited, and was restored by the scheduled `WalkDemoApi` task as a new process. Local and public `/health` remained HTTP 200; unauthenticated `/v1/me` remained HTTP 401. The persistent database reopened with one registered account and no communities, invitations, sponsor grant, sponsored challenge, verified activity, or claim.
- API recovery through the task was exercised with a controlled service shutdown. No Windows reboot or Fiber process failure was induced. The Fiber recovery supervisor remains attached to the existing two node processes; the nodes, identities, channel, and balances were not changed. RPCs 8227/8237 bind only to loopback.
- No sponsor account has been authorized and no challenge funding, participant activity, reward claim, or new payment has been created. A real registered sponsor account and a separate authenticated participant journey are required before the live Fiber funding harness can run. Reward activity remains fail-closed until an attestation verifier is provisioned.

## Current sponsor and challenge state (2026-12-08)

- The only registered Walk account was authorized locally as the dedicated testnet sponsor. The role change and one-account grant are audited; the cap is exactly 100,000,000 shannons (1 CKB). The app has a single sign-in flow; there is no self-service sponsor login or role selector. Sponsor UI appears for an account only after host authorization.
- The persistent challenge `Walk Together: 10K Steps` (`chl_bf0c9aab-6615-4bd1-a283-610875d0db1c`) is active and funded with exactly 1 testnet CKB. Payment hash: `0xf6affeb10236755929cfc43b813ccf8e2ca8f70da247010f2d2417049aad970d`. Fiber payer returned `Success`; receiver invoice returned `Paid`; existing channel IDs/states did not change. See `FIBER_TESTNET_PAYMENT_PROOF.md`.
- The user manually refreshed Challenges in Walk 1.2.1 on the Xiaomi and confirmed the active funded challenge card plus sponsor entry were visible. A second controlled API SIGTERM/recovery occurred after funding. API PID changed from 29780 to 32076; the same challenge remains active/confirmed in SQLite and the public HTTPS health check returns 200. The Fiber node processes were not restarted.
- Two real accounts are registered (one sponsor, one standard participant). The participant joined the funded challenge and accepted a community invitation. SQLite now contains two communities, three memberships, and two invitations; one community has both accounts, and the live backend leaderboard returns two member rows. Verified activity, claims, and payouts remain zero because there is no configured trusted activity verifier.
- The user confirmed the authenticated Community tab and their community detail/member screen loaded successfully on the Xiaomi.
- Read-only eligibility for the joined participant is `funded=true`, `joined=true`, `eligible=false` (`More verified steps are needed.`); no verified activity or reward claims exist.
- The user confirmed on the Xiaomi that the joined community detail displays both accounts under Members/Weekly movement with no network error. No member names or step totals were recorded.
- The user confirmed that Reward history on the participant account shows the correct `Nothing claimed yet` empty state without a service error.

## Release 1.2.2 and download route (2026-12-08)

- Current package: `artifacts/Walk-1.2.2-arm64-funnel.apk` (SHA-256 `FBA9AA3A0C313C0EA974EA4EA631248AF149A20ED151A8DC98524EE5C2DCBCB1`), debug-certificate signed (fingerprint `fac61745…033b9c`) for sideload compatibility; not a Play release key. The server serves exactly this file at `/download/android` (GET/HEAD, public, `no-cache`); if it is missing the route returns 404. To ship a new APK, update the filename in `backend/src/server.mjs` and restart the API.
- Restart procedure: take a snapshot with SQLite online backup (never copy only `walk.sqlite` — data lives in the WAL), stop only the API PID, wait for `WalkDemoApi` to relaunch it, then check `/health` (200), unauthenticated `/v1/challenges` (401), and that ports 8227/8237 stay loopback-only.
- Build: reuse Gradle outputs unless native code changed; delete `android/app/build/generated/assets` to force a fresh JS bundle, then verify new strings exist in `assets/index.android.bundle`. A build begun before client edits must be discarded.
- `.gitignore` now excludes all SQLite/db files, snapshots, `*-evidence-export*` and the demo policy file.
