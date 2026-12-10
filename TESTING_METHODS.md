# Automated testing options evaluated (2026-12-10)

Laptop: i7-8650U (8 threads), 15 GB RAM, 123 GB free, Windows 11, JDK 17, Android SDK with the emulator binary and **WHPX hardware acceleration usable**, no system image or AVD installed.

| Option | Verdict |
|---|---|
| **Node integration tests: real app client code against the real backend** (`tests/isolation.test.cjs`, `backend/test/*.test.mjs`, `tests/domain.test.cjs`) | **In use.** Fast, deterministic; covers accounts, isolation, accounting, social, races, fitness maths. 82 backend + domain + isolation tests. |
[PERSONAL ACTIVITY DETAILS REMOVED]
| React Native component tests (jest + testing-library) | Possible but needs new dev dependencies and Expo/RN module mocks; low return versus the pure-logic tests that already exist. Not adopted. |
| AndroidX instrumentation / UI Automator | Needs a native test APK and Gradle wiring in a CNG project (no checked-in android folder); the phone blocks it anyway. Heavy for the value. Not adopted. |
| **Emulator (Android 14+ image) + adb taps** | **Recommended next step.** WHPX works; an emulator has no Xiaomi restriction, allows adb input, a clean fresh-install, upgrade-from-Alpha-1 install, and safe synthetic Health Connect data (never touching the owner's real history). Cost: a system-image download of roughly 1.5 GB plus an AVD. **Not done: it needs the owner's go-ahead for the download.** |
| Maestro | Simple YAML flows over adb; works on an emulator. Adds a tool install; optional after the emulator exists. |

Chosen approach: keep the Node suites as the regression net; add one emulator for fresh install, upgrade, permission denial/revocation and Health Connect edit/delete scenarios, driven with plain `adb shell input`.
