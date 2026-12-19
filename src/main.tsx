import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// Android (Capacitor) integration. Everything below is a no-op on the web:
// the same bundle keeps running in the browser exactly as before.
if (Capacitor.isNativePlatform()) {
  (async () => {
    try {
      // Match the web theme-color (#0b0709 in index.html).
      await StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      await StatusBar.setBackgroundColor({ color: '#0b0709' }).catch(() => {});

      // Hardware back: walk the WebView history (BrowserRouter entries),
      // otherwise send the app to the background instead of closing it.
      await CapacitorApp.addListener('backButton', ({ canGoBack }) => {
        if (canGoBack) {
          window.history.back();
        } else {
          CapacitorApp.minimizeApp().catch(() => {});
        }
      }).catch(() => {});

      // External links (podcast/Spotify/YouTube/store pages, target=_blank
      // links, ...) open in the system browser instead of navigating the
      // WebView away from the app. Same-origin app links are untouched.
      document.addEventListener('click', (event) => {
        const anchor = (event.target as HTMLElement | null)?.closest?.('a');
        const href = anchor?.getAttribute('href') ?? '';
        if (!href || !/^https?:\/\//i.test(href)) return;
        try {
          if (new URL(href).origin === window.location.origin) return;
        } catch {
          return;
        }
        event.preventDefault();
        Browser.open({ url: href }).catch(() => {});
      }, true);

      await SplashScreen.hide({ fadeOutDuration: 300 }).catch(() => {});
    } catch {
      // Native bridge unavailable (shouldn't happen in the APK) — the web
      // app must keep working regardless.
    }
  })();
  // Safety net: never leave the splash screen stuck.
  window.setTimeout(() => {
    SplashScreen.hide().catch(() => {});
  }, 3000);
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister().catch(() => {});
    }
  }).catch(() => {});
  if ('caches' in window) {
    caches.keys().then((keys) => {
      for (const key of keys) {
        caches.delete(key).catch(() => {});
      }
    }).catch(() => {});
  }
}
