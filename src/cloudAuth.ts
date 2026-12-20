/**
 * Gmail OTP cloud login client.
 *
 * Talks to the separate backend in `netlify/functions/auth-*.mjs`
 * ("the alada base" — user records live in Netlify Blobs there, not on
 * the phone). The backend origin comes from:
 *   1. VITE_API_BASE_URL (baked at build time; in CI it is the
 *      ANDROID_API_BASE_URL repository variable), or
 *   2. same-origin when the app is hosted on the web (Netlify site).
 * The owner's deployed Netlify site is baked in as the default
 * fallback (DEFAULT_CLOUD_BASE below) so the APK connects to the
 * Gmail login server without requiring ANDROID_API_BASE_URL. If the
 * server itself has no mail provider configured, its error message
 * is shown honestly in the app instead of faking success.
 */
import { API_BASE_URL } from './apiBase';

export type CloudUser = {
  id: string;
  email: string;
  name: string;
  createdAt?: number;
  lastLoginAt?: number;
  loginCount?: number;
};

export type CloudSession = {
  token: string;
  email: string;
  name: string;
  userId: string;
};

type OtpRequestResponse = { ok: boolean; devOtp?: string; expiresInSec?: number };
type VerifyResponse = { ok: boolean; isNewUser?: boolean; token: string; user: CloudUser };
type MeResponse = { ok: boolean; user: CloudUser };

const SESSION_KEY = 'zynx-cloud-auth-v1';

/** Owner's deployed backend (Netlify site) — default when no build-time URL is set. */
const DEFAULT_CLOUD_BASE = 'https://legendary-scone-c9f1ca.netlify.app';

/** Backend origin for auth calls. */
export function cloudBaseUrl(): string {
  if (API_BASE_URL) return API_BASE_URL;
  try {
    const { protocol, hostname, origin } = window.location;
    const hostedOnWeb = /^https?:$/.test(protocol) && !/^(localhost|127\.0\.0\.1)$/.test(hostname);
    return hostedOnWeb ? origin : DEFAULT_CLOUD_BASE;
  } catch {
    return DEFAULT_CLOUD_BASE;
  }
}

/**
 * True when a real backend is reachable: a baked-in base URL, the
 * hosted web build (same-origin /.netlify/functions/auth-*), or the
 * owner's default site baked into cloudBaseUrl().
 */
export function isCloudConfigured(): boolean {
  return cloudBaseUrl().length > 0;
}

class CloudAuthError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function cloudFetch<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const base = cloudBaseUrl();
  const url = `${base}/.netlify/functions/${path}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: init.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as (Record<string, unknown> & { message?: string; error?: string }) | null;
    if (!res.ok) {
      throw new CloudAuthError(
        String(data?.message || data?.error || `Server error (${res.status}). Try again.`),
        data?.error ? String(data.error) : undefined,
      );
    }
    return data as T;
  } catch (err) {
    if (err instanceof CloudAuthError) throw err;
    throw new CloudAuthError('Could not reach the login server. Check your internet and try again.');
  } finally {
    window.clearTimeout(timer);
  }
}

/** Ask the server to email a 6-digit OTP to this Gmail address. */
export function requestGmailOtp(email: string): Promise<OtpRequestResponse> {
  return cloudFetch<OtpRequestResponse>('auth-request-otp', { method: 'POST', body: { email } });
}

/** Verify the OTP; on success the server creates/updates the user record and returns a session token. */
export function verifyGmailOtp(email: string, code: string, name?: string): Promise<VerifyResponse> {
  return cloudFetch<VerifyResponse>('auth-verify-otp', {
    method: 'POST',
    body: { email, code, name: name?.trim().slice(0, 40) || undefined, device: navigator.userAgent },
  });
}

/** Fetch the current user record with a stored token (refresh name/email). */
export function fetchCloudMe(token: string): Promise<MeResponse> {
  return cloudFetch<MeResponse>('auth-me', { method: 'GET', token });
}

export function getCloudSession(): CloudSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudSession;
    return parsed?.token && parsed?.email ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCloudSession(session: CloudSession): void {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* ignore */ }
}

export function clearCloudSession(): void {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}
