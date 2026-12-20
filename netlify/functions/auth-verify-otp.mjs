// POST /api/auth/verify-otp { email, code, name?, device? }
// Verifies the Gmail OTP, then creates or updates the user record in the
// separate database (Netlify Blobs store "zynx-auth", key user:<email>)
// and returns a 30-day signed session token.
import {
  OTP_MAX_ATTEMPTS, clientIp, hashOtp, json, kvDelete, kvGet, kvSet, newUserId,
  normalizeEmail, parseBody, preflight, prettyNameFromEmail, signToken,
} from '../lib/authLib.mjs';

export const handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  if ((event.httpMethod || '').toUpperCase() !== 'POST') return json(405, { error: 'method_not_allowed' });

  const body = parseBody(event);
  const email = normalizeEmail(body.email);
  if (!email) return json(400, { error: 'invalid_email', message: 'Enter a valid Gmail / email address.' });
  const code = String(body.code || '').replace(/\D/g, '').slice(0, 6);
  if (code.length !== 6) return json(400, { error: 'invalid_code', message: 'Enter the 6-digit code from your Gmail.' });

  const key = `otp:${email}`;
  const record = await kvGet(key);
  const now = Date.now();
  if (!record) {
    return json(400, { error: 'no_code', message: 'No code is pending for this email. Request a new code first.' });
  }
  if (!record.exp || record.exp < now) {
    await kvDelete(key);
    return json(400, { error: 'code_expired', message: 'That code has expired. Request a new code.' });
  }
  if ((record.attempts || 0) >= OTP_MAX_ATTEMPTS) {
    await kvDelete(key);
    return json(429, { error: 'too_many_tries', message: 'Too many wrong attempts. Request a new code.' });
  }
  if (hashOtp(email, code) !== record.hash) {
    const attempts = (record.attempts || 0) + 1;
    if (attempts >= OTP_MAX_ATTEMPTS) {
      await kvDelete(key);
      return json(429, { error: 'too_many_tries', message: 'Too many wrong attempts. Request a new code.', attemptsLeft: 0 });
    }
    await kvSet(key, { ...record, attempts });
    return json(401, {
      error: 'wrong_code',
      message: `Wrong code. ${OTP_MAX_ATTEMPTS - attempts} attempt(s) left.`,
      attemptsLeft: OTP_MAX_ATTEMPTS - attempts,
    });
  }

  await kvDelete(key);

  const userKey = `user:${email}`;
  const existing = await kvGet(userKey);
  const isNewUser = !existing;
  const suppliedName = String(body.name || '').trim().slice(0, 40);
  const user = {
    id: existing?.id || newUserId(),
    email,
    name: suppliedName || existing?.name || prettyNameFromEmail(email),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    lastLoginAt: now,
    loginCount: (existing?.loginCount || 0) + 1,
    lastUserAgent: String(body.device || event.headers?.['user-agent'] || '').slice(0, 200),
    lastIp: clientIp(event),
  };
  await kvSet(userKey, user);

  return json(200, {
    ok: true,
    isNewUser,
    token: signToken(user),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      loginCount: user.loginCount,
    },
  });
};
