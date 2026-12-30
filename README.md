# FF SENSI PRO

**Advanced Shizuku-powered sensitivity & system optimizer — a real, native Android app.**

Kotlin · Jetpack Compose · MVVM · Room · DataStore · Coroutines · official Shizuku API

---

## What this app is

A native Android utility that does five concrete jobs:

1. **Manages Free Fire sensitivity profiles** — six sliders (General, Red Dot, 2×, 4×, Sniper, Free Look) saved in a local Room database. Create, edit, duplicate, activate, delete, or start from a documented preset.
2. **Tunes a closed set of reversible Android system settings** — only through the official **Shizuku** API, only with per-change confirmation, always with the previous value saved first.
3. **Reports the device honestly** — RAM, CPU, density, resolution, refresh modes, battery, Android version, Shizuku connection state, ADB service state.
4. **Match ready + one-tap launch** — applies your chosen reversible tweaks (each command shown in the confirmation dialog), then opens Free Fire with the normal launcher intent.
5. **Aim drill** — a tap-precision and reaction-time drill that stores your trend locally, so you can improve with data instead of superstition.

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

## Why there is no aim-lock, no "ban bypass" and no "144 FPS unlock"

These were requested and are **intentionally absent**. They are not missing features — they are
things that cannot be done honestly:

| Request | Reality |
| --- | --- |
| Aim lock / auto headshot | Requires reading the game's screen or memory and moving the crosshair. That is a cheat: it violates the game's terms, anti-cheat detects overlay/injected input, and it ends in a permanent ban. Shipping a "hider" for it would be anti-cheat evasion. |
| Anti-ban / bypass | Same category. There is no safe, legal version of this. |
| Fake sensitivity UI "just for show" | The sliders save real, restorable profiles. A screen that pretends to do something it doesn't is a lie to whoever installs the app. |
| Guaranteed 144 FPS | Impossible. The frame rate is the lower of **(a)** the game's own per-device graphics cap, **(b)** the panel/OEM refresh policy, **(c)** thermal and power throttling. No third-party app can raise (a) or (b). What this app *can* do is make sure the system is not throttling you below your panel's limit — see the FPS readiness audit. |

The app states the real ceiling on screen instead of selling a number the hardware can't reach.

## Screens

| Tab | Contents |
| --- | --- |
| **Home** | Vector logo, Shizuku link card (live status + one-tap grant), device card, profile/backup/command counters, 4 quick actions, active profile with per-field meters, safety note |
| **Sensitivity** | Preset rail, profile cards (6 value tiles + activate/edit/copy/delete), full-screen bottom-sheet editor with per-field sliders and descriptions |
| **Optimizer** | Three tabs — **Touch**, **Display**, **Performance**. Touch/Display render a card per supported knob (now → proposed, suggested value chips, exact command preview, Apply / Restore). Performance is read-only telemetry |
| **Shizuku** | Status hero, connection report (installed / running / permission / API / server UID / ADB state), 4-step activation guide, copyable USB ADB command, device compatibility check, troubleshooting |
| **Settings** | Safety acknowledgement, confirm/haptics preferences, backup vault with per-row restore, execution-log entry point, danger zone (reset all / clear vault / clear log), about + safety model |
| **Execution log** | Every command with timestamp, exact shell string, before → after values and the result message |
| **Aim drill** (from Home) | Tap-precision + reaction drill: 24 targets, hit %, avg/best reaction, repeatability (±ms), avg distance from centre, local trend of the last 20 sessions |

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

### Match ready (Home)

One tap builds a plan from what the device actually supports — the three animation scales down to
0.5× and a peak-refresh request at the panel maximum — **only when the value would really change**.
The confirmation dialog lists every exact command with its before → after value; nothing runs
until you approve. After applying, Free Fire opens with the standard `getLaunchIntentForPackage`
intent (the same one your home screen uses).

### Performance (read-only)

RAM (total/available), CPU cores + peak frequency + hardware string, ABI/64-bit, storage, battery %, charging state, battery temperature, density, resolution, logical size in dp, current refresh rate and **all** reported refresh modes, Android version, manufacturer, brand, model.

### FPS readiness audit (Optimizer → Performance)

Checks the panel ceiling vs the current mode, the peak-refresh override, animation work, memory
pressure, free storage, battery saver, battery level and the platform thermal status — then prints
one honest sentence about the real ceiling:

> *Your panel tops out at 90 Hz (currently running at 60 Hz). Free Fire decides its own frame cap
> per device and graphics setting — no app can raise that cap.*

**Live refresh measurement:** the check samples `Display.refreshRate` five times over about a
second and reports the median as *measured Hz*, so "did the refresh change actually take effect?"
has a real answer instead of an assumption.

**Graceful unsupported handling:** every control is probed. If the device does not expose the knob, the row renders as *"Unsupported — nothing was executed"* instead of offering a fake button. Probe-only knobs (like `pointer_speed`) simply disappear from the actionable list when absent.

---

## Saved setup (change once, stays saved)

Every successful write is remembered per control in DataStore (`applied_control_values`), so:

* the Optimizer still shows your chosen value after an app restart, a reboot or a Shizuku
  reconnect — nothing has to be re-typed;
* a row whose device value already equals your saved value is marked **SAVED** in green;
* **Re-apply my saved setup** writes back only the rows that drifted, and shows every command in
  the confirmation dialog first;
* **Settings → Forget saved setup** clears the memory without touching the device.

Read-back verification compares numbers numerically, because Android echoes `120` back as
`120.0`; a string comparison used to produce a false "the device ignored the write" warning.

---

## Sensitivity: getting the values into the game

Free Fire has no API, overlay hook or file format this app may write to. So the sensitivity side
is deliberately a *reading and planning* tool, with the shortest honest path into the game:

* every profile has **Settings text** (copies `General: 60 / Red Dot: 55 / …` to the clipboard)
  and **Share** (plain `text/plain` intent);
* an on-screen **How these reach the game** card lists the five steps inside the game;
* every slider carries a practical `tuningHint` explaining what happens when it is too high or
  too low, so increments are informed instead of random.

---

## Adaptive layout

* The device card shows *this* phone's own name from `Build.MANUFACTURER`/`Build.MODEL`, without
  duplicating the manufacturer ("Redmi Note 10", not "Xiaomi Xiaomi Redmi Note 10").
* Screen content is capped at 560 dp and centred, so tablets and foldables do not stretch
  one-handed cards across the screen.
* The four Home quick actions re-flow to a 2×2 grid below 400 dp instead of truncating labels.
* Profile action rows scroll horizontally; the bottom bar keeps the parent tab highlighted on
  sub-screens (trainer → Home, log → Optimizer).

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
│   ├── device/                  # DeviceInfoProvider, FpsReadinessAuditor
│   └── game/                    # GameLauncher (normal launcher intent only)
├── data/
│   ├── db/                      # Room: profiles, execution log, backup vault
│   ├── prefs/                   # DataStore preferences
│   └── repo/                    # Profile / Log / Backup repositories
├── domain/                      # Sensitivity values, fields, starter presets
└── ui/
    ├── FFSensiProApp.kt         # NavHost + custom bottom bar
    ├── theme/                   # Colours, typography, Material 3 theme
    ├── components/              # Glass cards, neon buttons, indicators, dialogs, logo
    └── screens/                 # home · sensitivity · optimizer · shizuku · settings · logs · trainer
```

State handling: each screen owns a `ViewModel` exposing a single `StateFlow<UiState>`; Compose collects it with `collectAsStateWithLifecycle()`. Loading, empty, success and error states all have dedicated UI.

### Permissions

Only the Shizuku provider entry in `AndroidManifest.xml` (with `android.permission.INTERACT_ACROSS_USERS_FULL`, owned by Shizuku) and a `<queries>` element so Android 11+ can detect the Shizuku package. **No** network, storage, location or notification permissions.

---

### Ready-made builds in this repository

`dist/app-release.apk` is a CI-built, signed release APK mirrored into the repo (CI refreshes it
when a commit message contains `[publish-apk]`). `FF-SENSI-PRO-kivabe-install-korben.txt` is a
Bangla install / Shizuku / honest-FPS guide for whoever just wants to install the app.

## Verification status

* **Verified in CI:** `testDebugUnitTest` passes, `assembleDebug` and `assembleRelease` both produce
  installable APKs (workflow `FF SENSI PRO · build`, artifact `ff-sensi-pro-apks`).
* Compiles and assembles on JDK 17 / SDK 34, AGP 8.5.2, Kotlin 1.9.24, Compose BOM 2024.06.00.
* Unit tests cover value clamping, preset ranges, command composition, injection rejection, `wm density` / `wm size` output parsing, registry integrity, aim-drill statistics/encoding and every FPS-readiness threshold.
* The privileged paths (Shizuku handshake, `settings`/`wm` writes, backup & restore) require a **physical device with Shizuku running** — see the checklist below; they cannot be exercised by CI or on an emulator.
* Automated aiming, game file access, anti-cheat interaction and root are absent from the codebase by construction.

### On-device test checklist

1. Install the APK, open the **Shizuku** tab → confirm *not installed / offline* states are reported correctly.
2. Install + start Shizuku, tap **Grant permission**, approve in the Shizuku dialog → status flips to **SHELL ACCESS ACTIVE** with the correct server UID (2000).
3. Revoke permission in Shizuku → the app reports *Permission denied* and disables every write path.
4. Stop Shizuku → binder-dead event flips the UI to *Service offline*; restart it → the app reconnects without a restart.
5. Home → **Match ready** → confirm the listed commands → Free Fire should open; check the log
   shows each command with its previous value.
6. Optimizer → Performance → **Run readiness check** → the report should name your panel ceiling.
7. Home → **Aim drill** → finish one 24-target session → result + trend row appears.
8. Optimizer → change *Long-press timeout*, confirm before/after values, verify with
   `adb shell settings get secure long_press_timeout`.
9. **Restore** → the original value returns; the vault row disappears.
10. Change density and/or resolution, then **Reset all** → panel returns to stock size/density.
11. Open the execution log → every command above is present with its previous value.

---

## Disclaimer

FF SENSI PRO is an independent utility. It is not affiliated with, endorsed by, or sponsored by Garena or Free Fire. It contains no aim assist, no automation, no anti-cheat interaction and no game-file access — by design, not by omission. Sensitivity presets are starting suggestions you tune yourself; no outcome is promised. You are responsible for the system changes you confirm — every one of them is reversible from inside the app.
