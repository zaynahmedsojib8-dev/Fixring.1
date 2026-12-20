// POST /api/auth/request-otp { email }
// Generates a 6-digit Gmail OTP, stores only its HMAC hash (10 min expiry,
// max 5 tries, 60s resend cooldown), and emails the code to the user.
import {
  OTP_RESEND_COOLDOWN_MS, OTP_TTL_MS, devOtpAllowed, hashOtp, json, kvDelete, kvGet, kvSet,
  mailProviderConfigured, newOtpCode, normalizeEmail, parseBody, preflight, sendOtpEmail,
} from '../lib/authLib.mjs';

export const handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  if ((event.httpMethod || '').toUpperCase() !== 'POST') return json(405, { error: 'method_not_allowed' });

  const email = normalizeEmail(parseBody(event).email);
  if (!email) return json(400, { error: 'invalid_email', message: 'Enter a valid Gmail / email address.' });

  const key = `otp:${email}`;
  const existing = await kvGet(key);
  const now = Date.now();
  if (existing?.createdAt && now - existing.createdAt < OTP_RESEND_COOLDOWN_MS) {
    const retryAfter = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
    return json(429, { error: 'cooldown', message: `Please wait ${retryAfter}s before requesting a new code.`, retryAfter });
  }

  const code = newOtpCode();
  await kvSet(key, { hash: hashOtp(email, code), exp: now + OTP_TTL_MS, attempts: 0, createdAt: now });

  if (mailProviderConfigured()) {
    try {
      await sendOtpEmail(email, code);
    } catch (err) {
      await kvDelete(key);
      return json(502, {
        error: 'mail_failed',
        message: 'Could not send the email right now. Please try again in a minute.',
        detail: String(err?.message || err).slice(0, 160),
      });
    }
    return json(200, { ok: true, expiresInSec: Math.floor(OTP_TTL_MS / 1000) });
  }

  if (devOtpAllowed()) {
    // No mail provider configured: hand the code back to the app UI so it
    // shows on screen (zero-setup mode). Set AUTH_REQUIRE_MAIL=true and add
    // a mail provider before any public release.
    return json(200, { ok: true, devMode: true, devOtp: code, expiresInSec: Math.floor(OTP_TTL_MS / 1000) });
  }

  await kvDelete(key);
  return json(503, {
    error: 'mail_not_configured',
    message: 'Email sending is not set up on the server yet. The app owner must add a mail provider (see AUTH_SETUP.md).',
  });
};
