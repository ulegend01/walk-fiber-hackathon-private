# Second physical device: fresh install and upgrade checklist

Use a different Android phone (Android 9+, Health Connect available). Do not use your own phone's data. Use a throwaway email for the test account.
Public downloads today: the page https://[HOSTNAME REDACTED] serves **Alpha 1** (SHA-256 starts `51dabf67`). Alpha 2 candidate 9 is on the laptop at `artifacts/walk-alpha2-candidate9.apk` (SHA-256 `fbacdacb…410b`).

## A. Upgrade from the published Alpha 1
1. Download the public APK on the second phone, install, open, register, allow step access, set a goal, close the app. Note today's steps and goal.
2. Send candidate 9 to the phone (USB `adb install -r artifacts/walk-alpha2-candidate9.apk` with me, or a file transfer) and install it over Alpha 1 (Android should say "Update").
3. Open it. Expected: still signed in, same goal, same steps, no crash. Social tab shows the Friends row at the top.

## B. Fresh install of candidate 9 (second phone, or after uninstalling Alpha 1 there)
1. Install, open: onboarding appears. Register a new account. Decline step access first: Home must say Walk cannot read steps (not 0). Then allow it: steps appear after pull-to-refresh.
2. In Health Connect settings revoke Walk's step access, return to Walk: Home must say step access is off and keep saved history. Re-allow: steps return.
3. Sign out, sign in as another account: no data from the first account may appear on any screen. Sign out and in again.
4. Turn on airplane mode, open Walk: it must show saved data and a connection message, never "not authorised". Turn it off and pull to refresh.
5. Social: Friends row, search a handle, community create/join/leave.

## What I do from the laptop
adb install and launch, version/signature/checksum checks, and screenshots only after confirming Walk is the foreground app. I never enter passwords, grant Health Connect consent or use the second phone for anything else.

Record results in `ALPHA2_RELEASE_CHECKLIST.md` as **physical-device (second phone)**.
