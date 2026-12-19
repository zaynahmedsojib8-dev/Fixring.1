/**
 * Base URL for the app's own backend (`/api/fullmusic/*`, `/api/spotify/*`).
 *
 * - Web (Vite dev / Netlify / Vercel): leave VITE_API_BASE_URL unset. Requests
 *   stay same-origin relative paths, exactly as before.
 * - Android (Capacitor): the APK is served from https://localhost, so there is
 *   no same-origin backend. Set VITE_API_BASE_URL at build time to the origin
 *   where the Netlify functions are deployed (no trailing slash), e.g.
 *   VITE_API_BASE_URL=https://your-site.netlify.app
 *   The bundled app then talks to that deployed backend for full-length
 *   streams, Listening Party rooms and Spotify/YouTube matching, while the
 *   direct public-API fallbacks (iTunes, Saavn, LRCLIB) keep working offline
 *   of that backend. See ANDROID.md.
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';

const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const API_BASE_URL = rawBase.replace(/\/+$/, '');

/** Prefix a root-relative API path with API_BASE_URL (no-op when unset). */
export function apiUrl(path: string): string {
  if (!API_BASE_URL) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return path.startsWith('/') ? `${API_BASE_URL}${path}` : `${API_BASE_URL}/${path}`;
}

/**
 * Turn a possibly relative `/api/...` URL returned by the backend (for
 * example a stream URL inside a track object) into an absolute URL that
 * works from the Capacitor origin. Non-API URLs are returned unchanged.
 */
export function absoluteApiUrl(url?: string | null): string | undefined {
  if (!url) return url ?? undefined;
  if (url.startsWith('/api/')) return apiUrl(url);
  return url;
}

/**
 * Native HTTP via Capacitor (Android): requests go through the OS network
 * stack, so WebView CORS / origin blocks cannot kill public-API calls
 * (YouTube Innertube search, Saavn search) inside the APK. On web or on any
 * native failure these return null and callers fall back to fetch().
 */
async function nativeRequestJson(url: string, method: 'GET' | 'POST', body: unknown, timeoutMs: number, extraHeaders: Record<string, string> = {}): Promise<unknown> {
  const resP = CapacitorHttp.request({
    url,
    method,
    headers: { Accept: 'application/json', ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...extraHeaders },
    ...(method === 'POST' ? { data: JSON.stringify(body ?? {}) } : {}),
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
  });
  const timeoutP = new Promise<never>((_resolve, reject) => {
    window.setTimeout(() => reject(new Error('native-http-timeout')), timeoutMs + 2500);
  });
  const res = await Promise.race([resP, timeoutP]) as { status: number; data: unknown };
  if (!res || res.status < 200 || res.status >= 300) return null;
  if (typeof res.data === 'string') {
    try { return JSON.parse(res.data) as unknown; } catch { return null; }
  }
  return res.data ?? null;
}

export async function nativeGetJson<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  try {
    if (!Capacitor.isNativePlatform()) return null;
    return (await nativeRequestJson(url, 'GET', undefined, timeoutMs)) as T | null;
  } catch { return null; }
}

export async function nativePostJson<T>(url: string, body: unknown, timeoutMs = 8000, extraHeaders: Record<string, string> = {}): Promise<T | null> {
  try {
    if (!Capacitor.isNativePlatform()) return null;
    return (await nativeRequestJson(url, 'POST', body, timeoutMs, extraHeaders)) as T | null;
  } catch { return null; }
}
