// Shared helpers for the Zynx Gmail-OTP auth backend.
//
// Storage ("the separate base"): on Netlify this uses Netlify Blobs
// (store name: zynx-auth) — a durable key/value database that lives
// outside the app and survives deploys. Outside Netlify (local tests)
// it transparently falls back to JSON files in a temp directory.
//
// Secrets come from environment variables (set them in the Netlify UI,
// never in code): AUTH_SECRET, ADMIN_KEY, and ONE mail provider:
//   - RESEND_API_KEY (+ MAIL_FROM)           -> Resend API
//   - SMTP_HOST / SMTP_USER / SMTP_PASS      -> any SMTP server (e.g. Gmail app password)
//   - AUTH_ALLOW_DEV_OTP=true                -> test mode: OTP returned in the API response
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const TOKEN_TTL_SEC = 30 * 24 * 60 * 60;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
  'Access-Control-Max-Age': '86400',
};

export function json(status, body) {
  return {
    statusCode: status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
    body: JSON.stringify(body),
  };
}

export function preflight(event) {
  if ((event.httpMethod || '').toUpperCase() === 'OPTIONS') {
    return { statusCode: 204, headers: CORS, body: '' };
  }
  return null;
}

export function parseBody(event) {
  try {
    if (!event.body) return {};
    return JSON.parse(event.body);
  } catch {
    return {};
  }
}

export function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

function appSecret() {
  return process.env.AUTH_SECRET || 'zynx-dev-secret-change-in-netlify-env';
}

export function hashOtp(email, code) {
  return createHmac('sha256', appSecret()).update(`otp:${email}:${code}`).digest('hex');
}

export function newOtpCode() {
  return String(randomInt(100000, 1000000));
}

export function newUserId() {
  return randomUUID();
}

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

export function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({
    sub: user.id, email: user.email, name: user.name, iat: now, exp: now + TOKEN_TTL_SEC,
  }));
  const sig = createHmac('sha256', appSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  try {
    const [payload, sig] = String(token || '').split('.');
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', appSecret()).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export function bearerToken(event) {
  const headers = event.headers || {};
  const raw = headers.authorization || headers.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(raw);
  return match ? match[1].trim() : '';
}

export function isAdmin(event) {
  const key = process.env.ADMIN_KEY || '';
  if (!key) return false;
  const headers = event.headers || {};
  const given = headers['x-admin-key'] || headers['X-Admin-Key'] || '';
  const a = Buffer.from(String(given));
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function adminConfigured() {
  return Boolean(process.env.ADMIN_KEY);
}

export function clientIp(event) {
  const headers = event.headers || {};
  const fwd = headers['x-forwarded-for'] || headers['X-Forwarded-For'] || '';
  return String(fwd).split(',')[0].trim().slice(0, 80);
}

export function prettyNameFromEmail(email) {
  const local = String(email || '').split('@')[0] || 'Zynx User';
  const cleaned = local.replace(/[._-]+/g, ' ').replace(/\d+$/, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return (words || 'Zynx User').slice(0, 40);
}

// ---------------------------------------------------------------- storage
let storeMode = null; // 'blobs' | 'file'
let blobStore = null;
let initPromise = null;

function fileDir() {
  return process.env.ZYNX_AUTH_DATA_DIR || path.join(tmpdir(), 'zynx-auth-store');
}
function encodeKey(key) {
  return Buffer.from(key, 'utf8').toString('base64url');
}
function decodeKey(name) {
  return Buffer.from(name.replace(/\.json$/, ''), 'base64url').toString('utf8');
}

async function initStore() {
  if (storeMode) return;
  try {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore('zynx-auth');
    await store.get('__zynx_probe__');
    blobStore = store;
    storeMode = 'blobs';
  } catch {
    storeMode = 'file';
  }
}

async function withStore() {
  if (!initPromise) initPromise = initStore();
  await initPromise;
}

export async function kvGet(key) {
  await withStore();
  try {
    if (storeMode === 'blobs') {
      const raw = await blobStore.get(key);
      return raw ? JSON.parse(raw) : null;
    }
    const raw = await readFile(path.join(fileDir(), `${encodeKey(key)}.json`), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function kvSet(key, value) {
  await withStore();
  if (storeMode === 'blobs') {
    await blobStore.set(key, JSON.stringify(value));
    return;
  }
  const dir = fileDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${encodeKey(key)}.json`), JSON.stringify(value), 'utf8');
}

export async function kvDelete(key) {
  await withStore();
  try {
    if (storeMode === 'blobs') {
      await blobStore.delete(key);
      return;
    }
    await rm(path.join(fileDir(), `${encodeKey(key)}.json`), { force: true });
  } catch { /* already gone */ }
}

export async function kvListKeys(prefix) {
  await withStore();
  try {
    if (storeMode === 'blobs') {
      const res = await blobStore.list({ prefix });
      return (res.blobs || []).map((b) => b.key);
    }
    const names = await readdir(fileDir());
    return names.filter((n) => n.endsWith('.json')).map(decodeKey).filter((k) => k.startsWith(prefix));
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------- mail
function otpEmailContent(code) {
  const text = [
    'Your Zynx Player sign-in code is below.',
    '',
    `Code: ${code}`,
    '',
    'This code expires in 10 minutes. Never share it with anyone — Zynx will never ask for it in chat.',
    'If you did not request this, ignore this email.',
  ].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;background:#16070e;color:#fff;padding:28px;border-radius:16px;max-width:480px;margin:auto">
    <h2 style="margin:0 0 6px">Zynx Player</h2>
    <p style="color:#d6b8c4;margin:0 0 18px">Your sign-in code is below. It expires in 10 minutes.</p>
    <div style="font-size:34px;font-weight:800;letter-spacing:8px;text-align:center;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:16px">${code}</div>
    <p style="color:#9b7f8c;font-size:12px;margin:16px 0 0">Never share this code. If you did not request it, ignore this email.</p>
  </div>`;
  return { text, html };
}

export function mailProviderConfigured() {
  return Boolean(process.env.RESEND_API_KEY
    || (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS));
}

export function devOtpAllowed() {
  // Simple default: until a mail provider is configured, the OTP is handed
  // back to the app UI (shown on screen) so login works with zero mail
  // setup. Set AUTH_REQUIRE_MAIL=true to disable this and require real
  // email delivery (do that before any public release).
  return process.env.AUTH_REQUIRE_MAIL !== 'true';
}

/** Sends the OTP email. Throws on provider failure. Returns 'resend' | 'smtp'. */
export async function sendOtpEmail(email, code) {
  const { text, html } = otpEmailContent(code);
  const subject = 'Your Zynx Player sign-in code';
  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || 'Zynx Player <onboarding@resend.dev>',
        to: [email],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Resend failed (${res.status}) ${detail.slice(0, 160)}`);
    }
    return 'resend';
  }
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const nodemailer = (await import('nodemailer')).default;
    const port = Number(process.env.SMTP_PORT || 587);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await transport.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: email,
      subject,
      text,
      html,
    });
    return 'smtp';
  }
  throw new Error('No mail provider configured');
}
