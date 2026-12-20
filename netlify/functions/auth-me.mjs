// GET /api/auth/me  (Authorization: Bearer <token>)
// Returns the freshest copy of the signed-in user's record from the database.
import { bearerToken, json, kvGet, preflight, verifyToken } from '../lib/authLib.mjs';

export const handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  if ((event.httpMethod || '').toUpperCase() !== 'GET') return json(405, { error: 'method_not_allowed' });

  const payload = verifyToken(bearerToken(event));
  if (!payload?.email) return json(401, { error: 'unauthorized', message: 'Not signed in.' });

  const user = await kvGet(`user:${payload.email}`);
  if (!user) return json(404, { error: 'user_not_found', message: 'Account no longer exists.' });

  return json(200, {
    ok: true,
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
