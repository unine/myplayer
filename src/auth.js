// Password login with a signed, HttpOnly session cookie. Nothing is stored
// server-side: changing the password or the Google key signs everyone out.

const COOKIE = 'session';
const MAX_AGE = 90 * 24 * 60 * 60;
const encoder = new TextEncoder();

async function signingKey(env) {
  const secret = `${env.APP_PASSWORD}\n${env.GOOGLE_SERVICE_ACCOUNT}`;
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const toHex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));

export async function passwordMatches(env, attempt) {
  if (typeof attempt !== 'string') return false;
  // Comparing through HMAC verify keeps the check constant-time.
  const key = await signingKey(env);
  const expected = await crypto.subtle.sign('HMAC', key, encoder.encode(env.APP_PASSWORD));
  return crypto.subtle.verify('HMAC', key, expected, encoder.encode(attempt));
}

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function sessionCookie(request, env, now = Date.now()) {
  const expires = String(Math.floor(now / 1000) + MAX_AGE);
  const signature = await crypto.subtle.sign('HMAC', await signingKey(env), encoder.encode(`session:${expires}`));
  return cookie(request, `${expires}.${toHex(signature)}`, MAX_AGE);
}

export const clearedCookie = (request) => cookie(request, '', 0);

export async function hasSession(request, env, now = Date.now()) {
  const match = /(?:^|;\s*)session=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('Cookie') ?? '');
  if (!match || Number(match[1]) * 1000 < now) return false;
  return crypto.subtle.verify('HMAC', await signingKey(env), fromHex(match[2]), encoder.encode(`session:${match[1]}`));
}
