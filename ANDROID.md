# Midnight Groups Music — Android (Capacitor) build guide

This project is the existing React + TypeScript + Vite web app, packaged
for Android with [Capacitor](https://capacitorjs.com) 8. Nothing about the
app itself was rebuilt: same UI, same features (music player, lyrics,
playlist transfer, listening party, local/offline library), same
integrations. Capacitor simply bundles the production web build into an
Android WebView app.

| Setting | Value |
| --- | --- |
| App name | Midnight Groups Music |
| Application ID | `com.midnightgroups.music` (change before first Play Store upload if you want your own) |
| Capacitor | 8.7.1 (latest stable-8 line: Android SDK 36, Gradle 8.14.3, AGP 8.13.0) |
| Web build output (`webDir`) | `site` (`npm run build:app` → Vite, see `vite.config.ts`) |
| Min / target SDK | 24 / 36 |
| Permissions | `INTERNET`, `ACCESS_NETWORK_STATE` only (file import uses the system picker; offline songs live in IndexedDB) |

## Prerequisites (local build)

- Node.js 22 (`nvm use` reads `.nvmrc`)
- JDK 21 (Capacitor 8's Android library compiles at Java 21 source level;
  Android Studio's bundled JetBrains Runtime works)
- Android Studio (current stable) **or** the Android SDK command-line tools
  with `platforms;android-36` and `build-tools;36.0.0` installed

## Build a debug APK

```bash
npm install
npm run cap:android        # vite build → cap sync android → gradle assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Or open the project in Android Studio: **Open** the `android/` folder, let
it sync Gradle, then **Build → Build APK(s)**.

## Build a signed release APK

No signing credentials are stored in this repo (and none should be).
Create your own keystore **once**, keep it somewhere safe (losing it means
you can never update the Play Store listing under the same app), and never
commit it:

```bash
keytool -genkeypair -v -keystore release.keystore -alias midnight \
  -keyalg RSA -keysize 2048 -validity 10000
```

Create `android/keystore.properties` (git-ignored) next to `android/`:

```properties
storeFile=release.keystore
storePassword=YOUR_STORE_PASSWORD
keyAlias=midnight
keyPassword=YOUR_KEY_PASSWORD
```

`storeFile` is resolved relative to the `android/app/` module, so put
`release.keystore` in `android/app/` (also git-ignored via `*.keystore`).
Then:

```bash
npm run cap:android:release
# APK: android/app/build/outputs/apk/release/app-release.apk
```

`android/app/build.gradle` only applies this signing config when
`android/keystore.properties` exists; debug builds are unaffected.

### GitHub Actions signing (optional)

The workflow in `.github/workflows/build-android-apk.yml` always builds
the debug APK and, on push builds, commits it to `artifacts/app-debug.apk`
on the same branch so it can be downloaded directly from GitHub (in
addition to the workflow-run artifact).
To also get a signed release APK from CI, add these
repository **secrets** (Settings → Secrets and variables → Actions):
`ANDROID_KEYSTORE_BASE64` (base64 of your `.keystore`),
`ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
The workflow detects them and builds `assembleRelease` only when present.

## The backend (`/api/*`) — read this

On the web, `/api/fullmusic/*` and `/api/spotify/*` are served by the Vite
dev middleware locally and by the Netlify functions
(`netlify/functions/`) when deployed. An APK has no server inside it, so:

- **Bundled without a backend URL** (default): the app shell, catalog,
  local/offline library, lyrics import, and all direct public-API features
  (iTunes previews, saavn.dev search, LRCLIB lyrics, Wikipedia) work.
  Full-length stream resolving, Listening Party rooms and the
  Spotify/YouTube engine call `/api/*` on the app's own origin
  (`https://localhost`) and fail gracefully to the built-in fallbacks.
- **Bundled with a backend URL** (full feature parity): set
  `VITE_API_BASE_URL` at build time to the origin where the Netlify
  functions are deployed (no trailing slash), e.g.

  ```bash
  VITE_API_BASE_URL=https://your-site.netlify.app npm run cap:sync
  ```

  All `/api/*` calls (including stream URLs returned by the backend) are
  then routed to that origin. In GitHub Actions, set the repository
  **variable** `ANDROID_API_BASE_URL` instead.

This is the one manual step that needs your deployed site URL — it is not
stored anywhere in this repo, so it was not invented here.

## Android behaviour notes

- **Back button** (`@capacitor/app`): goes back through in-app history;
  on the first screen it minimises the app instead of closing it.
- **Status bar**: dark style on the app's `#0b0709` theme colour.
- **Splash screen**: brand icon on `#0b0709`, hidden by the app once the
  first screen renders (`@capacitor/splash-screen`, auto-hide off).
- **External links**: http(s) links to other origins (podcasts, stores…)
  open in the system browser (`@capacitor/browser`) instead of navigating
  the WebView away from the app.
- **File pickers / uploads**: audio, lyric and cover imports use the
  WebView's system file picker; files are stored in IndexedDB.
- **Audio in background**: playback uses the WebView's HTML5 audio, like
  the web app. Android may pause WebView audio when the app is
  backgrounded/screen-off depending on the device — a native foreground
  media service would be a separate feature and was not added. Test on a
  real device (see below).
- **Downloads**: “download for offline” stores into IndexedDB and works in
  the WebView. The small blob exports (lyrics `.lrc`, share-card PNG) use
  `a[download]`, which some Android WebViews ignore — needs a device test.

## Install on a phone

Debug/release APKs are installable directly: copy the APK to the phone
(or download it from Drive/CI artifacts), allow **Install unknown apps**
for your browser/Files app when prompted, and tap the APK. Or:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## Regenerating icons / splash

Sources live in `resources/` (`icon.png`, `splash.png`, generated from
`public/brand/midnight-group-player.svg` on the `#0b0709` background).
After replacing them:

```bash
npx capacitor-assets generate --android
npx cap sync android
```

## Real-device test checklist

These cannot be verified without a physical Android phone/emulator:

1. Playback incl. lock screen / background behaviour (see note above).
2. Listening Party room create/join (needs `VITE_API_BASE_URL`).
3. Playlist transfer file import (Spotify/YouTube text + `.json`/`.m3u` files).
4. Offline download → airplane mode → play downloaded song.
5. Lyrics `.lrc` export and share-card PNG download.
6. Back-button behaviour on every tab/player.
7. Layout on a small (~360dp) and a large/tablet screen.
