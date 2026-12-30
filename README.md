# FF SENSI PRO

**Advanced Shizuku-powered sensitivity & system optimizer — a real, native Android app.**

Kotlin · Jetpack Compose · MVVM · Room · DataStore · Coroutines · official Shizuku API

---

## What this app is

A native Android utility that does three concrete jobs:

1. **Manages Free Fire sensitivity profiles** — six sliders (General, Red Dot, 2×, 4×, Sniper, Free Look) saved in a local Room database. Create, edit, duplicate, activate, delete, or start from a documented preset.
2. **Tunes a closed set of reversible Android system settings** — only through the official **Shizuku** API, only with per-change confirmation, always with the previous value saved first.
3. **Reports the device honestly** — RAM, CPU, density, resolution, refresh modes, battery, Android version, Shizuku connection state, ADB service state.

## What this app deliberately does **not** do

| Never | Why |
| --- | --- |
| Request root | Shizuku (shell/ADB) is enough and is the documented path |
| Modify Free Fire files, memory or assets | Out of scope, and violates the game's terms |
| Inject touch events / automate aiming / bypass anti-cheat | Out of scope |
| Run arbitrary shell commands | Only fixed, typed, validated controls from a closed registry |
| Execute silently or in the background | Every write is confirmed and logged |
| Promise FPS gains or headshots | Sensitivity values are **your** recommendations, nothing more |

---

## Screens

| Tab | Contents |
| --- | --- |
| **Home** | Vector logo, Shizuku link card (live status + one-tap grant), device card, profile/backup/command counters, 4 quick actions, active profile with per-field meters, safety note |
| **Sensitivity** | Preset rail, profile cards (6 value tiles + activate/edit/copy/delete), full-screen bottom-sheet editor with per-field sliders and descriptions |
| **Optimizer** | Three tabs — **Touch**, **Display**, **Performance**. Touch/Display render a card per supported knob (now → proposed, suggested value chips, exact command preview, Apply / Restore). Performance is read-only telemetry |
| **Shizuku** | Status hero, connection report (installed / running / permission / API / server UID / ADB state), 4-step activation guide, copyable USB ADB command, device compatibility check, troubleshooting |
| **Settings** | Safety acknowledgement, confirm/haptics preferences, backup vault with per-row restore, execution-log entry point, danger zone (reset all / clear vault / clear log), about + safety model |
| **Execution log** | Every command with timestamp, exact shell string, before → after values and the result message |

Design: deep-black base, deep-red/neon-red accents, glassmorphism cards with hairline gradient borders, animated pulse dots, press-scale buttons, custom bottom navigation with an animated selection pill.

---

## Supported system settings

All of these are read first, written only after confirmation, verified by reading back, and restorable.

### Touch responsiveness

| Control | Key | Type / range |
| --- | --- | --- |
| Window animation scale | `settings global window_animation_scale` | 0.0 – 2.0 |
| Transition animation scale | `settings global transition_animation_scale` | 0.0 – 2.0 |
| Animator duration scale | `settings global animator_duration_scale` | 0.0 – 2.0 |
| Long-press timeout | `settings secure long_press_timeout` | 100 – 1500 ms |
| Pointer speed | `settings system pointer_speed` | −7 … 7 *(probe-only: hidden when the firmware does not define it)* |
| Touch exploration | `settings secure touch_exploration_enabled` | 0 / 1 |

### Display

| Control | Command | Notes |
| --- | --- | --- |
| Display density | `wm density <dpi>` / `wm density reset` | 200 – 1200 dpi |
| Render resolution | `wm size <WxH>` / `wm size reset` | derived from the real panel size (100/90/85/80 %) |
| Peak refresh rate | `settings system peak_refresh_rate` | chips built from the panel's own reported modes |

### Performance (read-only)

RAM (total/available), CPU cores + peak frequency + hardware string, ABI/64-bit, storage, battery %, charging state, battery temperature, density, resolution, logical size in dp, current refresh rate and **all** reported refresh modes, Android version, manufacturer, brand, model.

**Graceful unsupported handling:** every control is probed. If the device does not expose the knob, the row renders as *"Unsupported — nothing was executed"* instead of offering a fake button. Probe-only knobs (like `pointer_speed`) simply disappear from the actionable list when absent.

---

## Safety & restore model

```
read  →  validate  →  capture current value  →  confirm  →  execute  →  read back & verify  →  log
```

* **Validation** happens in the control object (`SettingControl.isValidValue`), so the UI can never build a shell string. Injection attempts like `0.5; reboot` fail validation and are rejected before execution.
* **Backup vault** stores the *first* observed value per control (`null` = device was on its stock default, so restore replays `settings delete` / `wm … reset`). Later applies only update `lastAppliedRaw`.
* **Restore** replays those captured values, then removes the row. **Reset all** sends every supported control back to stock and clears the vault.
* **Serialised execution** — one mutex around all shell calls, so two screens can never race the same setting.
* **Hard timeout** (20 s) per command; a hung shell is destroyed rather than ANR-ing the UI.
* **Honest failures** — stderr and exit codes are logged verbatim; a value the OEM silently ignores is reported as *"Written, but the device reads back X"*.

---

## Requirements

* Android **8.0 (API 26)** or newer
* [Shizuku](https://shizuku.rikka.app/) installed and started (wireless debugging on Android 11+, or USB ADB)
* No root

### Starting Shizuku

**Wireless debugging (Android 11+)**

1. Enable Developer options → **Wireless debugging**.
2. Open the Shizuku app → *Start via wireless debugging* → pair with the code Android shows.
3. Return to FF SENSI PRO → **Shizuku** tab → **Grant permission**.

**USB ADB**

```bash
adb shell sh /storage/emulated/0/Android/data/moe.shizuku.privileged.api/start.sh
```

The command is also shown (and copyable) inside the app.

> Shizuku stops after every reboot. Open it and start the service again — FF SENSI PRO detects the drop immediately via `OnBinderDeadListener` and re-detects it on reconnect.

---

## Build

### Android Studio

1. **Open** this folder (Gradle project root).
2. Let Gradle sync (JDK 17, Android SDK 34 required).
3. Run ▶ on a device, or *Build → Build Bundle(s)/APK(s) → Build APK(s)*.

### Command line

```bash
./gradlew assembleDebug      # app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease    # app/build/outputs/apk/release/app-release.apk
./gradlew testDebugUnitTest  # unit tests for validation + domain logic
```

Debug builds use the application id suffix `.debug` so they can sit next to a release build.

### Release signing

`app/build.gradle.kts` reads signing material from environment variables or Gradle properties:

```properties
# ~/.gradle/gradle.properties
ffsensi.keystore=/absolute/path/release.jks
ffsensi.keystorePassword=…
ffsensi.keyAlias=…
ffsensi.keyPassword=…
```

…or `FFSENSI_KEYSTORE`, `FFSENSI_KEYSTORE_PASSWORD`, `FFSENSI_KEY_ALIAS`, `FFSENSI_KEY_PASSWORD`.
If no keystore is present the release build **falls back to debug signing** so `assembleRelease` still yields an installable, R8-minified APK.

### CI + ready-to-install APKs

`.github/workflows/android-build.yml` runs on every push: unit tests → `assembleDebug` → `assembleRelease`, uploads both APKs as the `ff-sensi-pro-apks` artifact **and** refreshes a rolling GitHub Release tagged `apk-latest` that holds the two APKs.

Download the newest build from **[Releases → FF SENSI PRO · latest APKs](https://github.com/zaynahmedsojib8-dev/Fixring.1/releases/tag/apk-latest)**:

* [`app-debug.apk`](https://github.com/zaynahmedsojib8-dev/Fixring.1/releases/download/apk-latest/app-debug.apk) — debug build, package `com.fixring.ffsensipro.debug`
* [`app-release.apk`](https://github.com/zaynahmedsojib8-dev/Fixring.1/releases/download/apk-latest/app-release.apk) — R8-minified release build, package `com.fixring.ffsensipro`

then:

```bash
adb install -r app-debug.apk          # or app-release.apk
```

> CI builds are unsigned-by-you unless a keystore is configured: the release APK falls back to the
> debug key, which is perfect for sideloading but not for store distribution. Configure a keystore
> (see above) before publishing anywhere else.

---

## Project layout

```
app/src/main/java/com/fixring/ffsensipro/
├── FFSensiApplication.kt        # manual DI container + Shizuku bootstrap
├── MainActivity.kt              # edge-to-edge Compose host
├── core/
│   ├── shizuku/                 # ShizukuManager (binder listeners, permission, probing)
│   ├── shell/                   # ShellExecutor (mutex, timeout, no silent retries)
│   ├── settings/                # SettingControl types, registry, SystemSettingsController
│   └── device/                  # DeviceInfoProvider (RAM/CPU/display/battery)
├── data/
│   ├── db/                      # Room: profiles, execution log, backup vault
│   ├── prefs/                   # DataStore preferences
│   └── repo/                    # Profile / Log / Backup repositories
├── domain/                      # Sensitivity values, fields, starter presets
└── ui/
    ├── FFSensiProApp.kt         # NavHost + custom bottom bar
    ├── theme/                   # Colours, typography, Material 3 theme
    ├── components/              # Glass cards, neon buttons, indicators, dialogs, logo
    └── screens/                 # home · sensitivity · optimizer · shizuku · settings · logs
```

State handling: each screen owns a `ViewModel` exposing a single `StateFlow<UiState>`; Compose collects it with `collectAsStateWithLifecycle()`. Loading, empty, success and error states all have dedicated UI.

### Permissions

Only the Shizuku provider entry in `AndroidManifest.xml` (with `android.permission.INTERACT_ACROSS_USERS_FULL`, owned by Shizuku) and a `<queries>` element so Android 11+ can detect the Shizuku package. **No** network, storage, location or notification permissions.

---

## Verification status

* **Verified in CI:** `testDebugUnitTest` passes, `assembleDebug` and `assembleRelease` both produce
  installable APKs (workflow `FF SENSI PRO · build`, artifact `ff-sensi-pro-apks`).
* Compiles and assembles on JDK 17 / SDK 34, AGP 8.5.2, Kotlin 1.9.24, Compose BOM 2024.06.00.
* Unit tests cover value clamping, preset ranges, command composition, injection rejection, `wm density` / `wm size` output parsing and registry integrity.
* The privileged paths (Shizuku handshake, `settings`/`wm` writes, backup & restore) require a **physical device with Shizuku running** — see the checklist below; they cannot be exercised by CI or on an emulator.
* Automated aiming, game file access, anti-cheat interaction and root are absent from the codebase by construction.

### On-device test checklist

1. Install the APK, open the **Shizuku** tab → confirm *not installed / offline* states are reported correctly.
2. Install + start Shizuku, tap **Grant permission**, approve in the Shizuku dialog → status flips to **SHELL ACCESS ACTIVE** with the correct server UID (2000).
3. Revoke permission in Shizuku → the app reports *Permission denied* and disables every write path.
4. Stop Shizuku → binder-dead event flips the UI to *Service offline*; restart it → the app reconnects without a restart.
5. Optimizer → change *Long-press timeout*, confirm before/after values, verify with
   `adb shell settings get secure long_press_timeout`.
6. **Restore** → the original value returns; the vault row disappears.
7. Change density and/or resolution, then **Reset all** → panel returns to stock size/density.
8. Open the execution log → every command above is present with its previous value.

---

## Disclaimer

FF SENSI PRO is an independent utility. It is not affiliated with, endorsed by, or sponsored by Garena or Free Fire. Sensitivity presets are starting suggestions you tune yourself; no outcome is promised. You are responsible for the system changes you confirm — every one of them is reversible from inside the app.
