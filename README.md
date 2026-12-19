# Midnight Groups music demo

A responsive music app built with React, TypeScript, and Vite.

## Run

```bash
npm install
npm run dev
```

## Android app (APK)

The same app is packaged for Android with Capacitor — see
[ANDROID.md](ANDROID.md) for how to build and sign the APK
(`npm run cap:android` → `android/app/build/outputs/apk/debug/app-debug.apk`),
and how to point the APK at the deployed `/api/*` backend.

## What works

- Home, browse, radio mixes, search, artist, collection, and library views
- Live song search through the public iTunes Search API
- Catalog previews with playback, queue, shuffle, repeat, seeking, and volume
- Import full-length local audio into IndexedDB; files named `Artist - Title.ext` can replace matching catalog previews
- Lossless source status for verified FLAC, uncompressed WAV, and AIFF files (not for compressed previews)
- Word-by-word LRCLIB lyrics when available, line-synced fallback, and enhanced `.lrc` lyric import
- Liked songs, playlists, and recently played stored in this browser

This is an independent frontend demo. The public iTunes Search API provides short previews, not licensed full-length catalog streams. Songs such as "Espresso" play in full only when you import a matching local file that you have the right to use. The Lossless badge identifies a verified local lossless source; it cannot upgrade a compressed stream. LRCLIB lyrics are fetched when available; precise word timing is shown only when supplied by LRCLIB or an imported enhanced `.lrc`/YAML file. Local files, imported lyrics, playlists, and likes are stored in this browser, not synced to an account. Artwork, previews, and online lyrics require an internet connection. Existing browser-saved playlists and likes are retained across the rebrand.
