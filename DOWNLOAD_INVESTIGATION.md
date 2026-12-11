# Download failure investigation (11 Dec 2026, 22:10-22:20 local)

## Verified
- Laptop on mains (75% and charging at 22:14; it had been on battery earlier). API, both Fiber nodes and Tailscale running. **Funnel is on** (`tailscale funnel status`: "Funnel on", `/` proxies to 127.0.0.1:8787), not private Serve.
- Public DNS (Google 8.8.8.8, Cloudflare 1.1.1.1, local) all return Tailscale's public ingress addresses (176.58.90.x). Certificate valid (HTTPS handshakes succeed).
- **From outside my network** (a fetch run from a separate service): `/health` returned 200, the landing page returned 200 and showed 1.4.8 alpha 7. The APK fetch there read the first 10 MB, then that tool stopped by its own 10 MB cap, so the full transfer was not proven from outside.
- Server: 54,298,099 bytes, correct headers; before today it had **no Range/resume support** and logged only that a download started.
- Download requests reached the server from at least three different visitors (hashed): your phone (many repeated attempts: 3 at 20:20, 5 at 21:13), and two others at 20:40 and 21:13 with one attempt each. So the request reaches the laptop; the failure is during the transfer.
- The laptop's network is a Wi-Fi link to an Airtel 5G router (`Airtel_W3000H PLUS`, public IPv4 105.113.34.78, nearest Tailscale relay Paris at about 145 ms). It is not your phone's hotspot, so disconnecting your phone should not have changed it (the Android phone `xiaomi-13t` shows offline in Tailscale, last seen 3 days ago).

## Not valid evidence
My own downloads on the laptop took 0.3 to 1 second (over 50 MB/s). That cannot be the internet path, so it proves nothing about outside users, as you said.

## Most likely cause (not proven)
A 54 MB file is pushed through Funnel from a home 5G connection with limited and variable upload and a relayed (Paris) path. Funnel has undisclosed bandwidth limits. Any stall dropped the connection and, with no resume support, the phone restarted from zero: the repeated attempts in the log match that. I could not measure upload speed from here (no external speed test host).

## Changes made (deployed 22:16, safe restart)
- Resumable downloads (HTTP Range, 206/416), `Accept-Ranges`, safer streaming.
- The API log now records `[download] completed` or `ABORTED` with bytes and seconds for every download, so the next failure is visible.
- Tests: 152 pass.

## Independent distribution (prepared, not published)
The exact signed 1.4.8 file is staged in `artifacts/mirror-staging/` with its SHA-256 and release notes (hash matches the published file). `gh` (GitHub CLI) is not installed and no GitHub login exists here, so GitHub Releases needs you to log in; Google Drive needs your Google account. Fastest: upload `Walk-1.4.8-alpha7-arm64.apk` to Google Drive, share "Anyone with the link", and send me the link so I can add it to the landing page as the main download button.
