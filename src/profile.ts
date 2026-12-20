/**
 * Local party profile ("sign-up" without a server).
 *
 * The app has no account backend, so identity is stored on-device:
 * display name + optional 4-digit PIN (SHA-256 hashed). The name is what
 * shows next to chat messages and in the member list during Listening
 * Party. Guests get an auto-generated "Guest-XXXX" name and can keep or
 * change it any time. This is a local lock/profile, not server auth —
 * party transport is peer-to-peer over public MQTT either way.
 */

export type PartyProfile = {
  name: string;
  guest: boolean;
  hasPin: boolean;
  pinHash?: string;
  createdAt: number;
  /** Gmail address when signed in with Gmail OTP. */
  email?: string;
  cloudUserId?: string;
};

const PROFILE_KEY = 'zynx-party-profile-v1';
const LOGIN_V2_KEY = 'zynx-login-v2-done';
const LOGIN_V3_KEY = 'zynx-login-v3-done';
const LOGIN_V4_KEY = 'zynx-login-v4-done';

/** True once the user has seen/completed the app-level login sheet (v2). */
export function hasSeenLoginV2(): boolean {
  try { return localStorage.getItem(LOGIN_V2_KEY) === '1'; } catch { return true; }
}

export function markLoginSeenV2(): void {
  try { localStorage.setItem(LOGIN_V2_KEY, '1'); } catch { /* ignore */ }
}

/** True once the user has seen/completed the pro login page (v3). */
export function hasSeenLoginV3(): boolean {
  try { return localStorage.getItem(LOGIN_V3_KEY) === '1'; } catch { return true; }
}

export function markLoginSeenV3(): void {
  try { localStorage.setItem(LOGIN_V3_KEY, '1'); } catch { /* ignore */ }
}

/** True once the user actually entered via login/sign-up/Gmail/guest (v4).
 *  Unlike v2/v3, merely dismissing the sheet never sets this. */
export function hasSeenLoginV4(): boolean {
  try { return localStorage.getItem(LOGIN_V4_KEY) === '1'; } catch { return true; }
}

export function markLoginSeenV4(): void {
  try { localStorage.setItem(LOGIN_V4_KEY, '1'); } catch { /* ignore */ }
}

export function loadProfile(): PartyProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PartyProfile;
    if (!parsed || typeof parsed.name !== 'string' || !parsed.name.trim()) return null;
    return {
      name: parsed.name,
      guest: !!parsed.guest,
      hasPin: !!parsed.hasPin && !!parsed.pinHash,
      pinHash: parsed.pinHash,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      email: typeof parsed.email === 'string' && parsed.email.trim() ? parsed.email : undefined,
      cloudUserId: typeof parsed.cloudUserId === 'string' && parsed.cloudUserId ? parsed.cloudUserId : undefined,
    };
  } catch {
    return null;
  }
}

export function saveProfile(profile: PartyProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch { /* ignore */ }
}

export function clearProfile(): void {
  try {
    localStorage.removeItem(PROFILE_KEY);
  } catch { /* ignore */ }
}

export function guestName(): string {
  return `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
}

/** SHA-256 hex of the PIN (falls back to a simple hash if WebCrypto is unavailable). */
export async function hashPin(pin: string): Promise<string> {
  const text = pin.trim();
  try {
    if (crypto?.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`zynx-party:${text}`));
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch { /* fall through */ }
  let hash = 5381;
  const salted = `zynx-party:${text}`;
  for (let i = 0; i < salted.length; i += 1) {
    hash = ((hash << 5) + hash + salted.charCodeAt(i)) >>> 0;
  }
  return `djb2-${hash.toString(36)}`;
}

export async function verifyPin(profile: PartyProfile, pin: string): Promise<boolean> {
  if (!profile.hasPin || !profile.pinHash) return true;
  const candidate = await hashPin(pin);
  return candidate === profile.pinHash;
}

/** Deterministic pleasant avatar background for a display name. */
export function avatarColorFor(name: string): string {
  let hash = 7;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 360;
  }
  return `hsl(${hash}, 65%, 42%)`;
}
