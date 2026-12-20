import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Existing Vite production output (see vite.config.ts build.outDir).
  webDir: 'site',
  appId: 'com.midnightgroups.music',
  appName: 'Zynx Player',
  server: {
    // The bundled web app is served from https://localhost inside the APK.
    // Do NOT set server.url here: the app must work from its bundled assets,
    // with VITE_API_BASE_URL (build-time) pointing /api/* calls at the
    // deployed backend. See ANDROID.md.
    androidScheme: 'https',
  },
  android: {
    // Files picked with <input type="file"> (audio/lyrics/covers) and
    // downloads stay in the WebView; external http(s) links are opened
    // with the Browser plugin from src/main.tsx.
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      launchAutoHide: false,
      backgroundColor: '#0b0709',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    CapacitorHttp: {
      // Native HTTP for public APIs (YouTube/Saavn search): bypasses WebView
      // CORS/origin blocks inside the APK. fetch() fallback stays in code.
      enabled: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b0709',
      overlaysWebView: false,
    },
  },
};

export default config;
