import { clearedCookie, hasSession, passwordMatches, sessionCookie } from './auth.js';
import { DriveError, listTracks, streamTrack } from './drive.js';
import { playlistRoute } from './playlists.js';

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

async function login(request, env) {
  const visitor = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const allowed = await env.LOGIN_LIMITER?.limit({ key: visitor });
  if (allowed && !allowed.success) return json({ error: 'Too many attempts. Wait a minute and try again.' }, 429);

  const body = await request.json().catch(() => null);
  if (!(await passwordMatches(env, body?.password))) return json({ error: 'Wrong password.' }, 401);
  return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(request, env) });
}

async function route(request, env) {
  const { pathname } = new URL(request.url);
  const missing = ['APP_PASSWORD', 'GOOGLE_SERVICE_ACCOUNT', 'DRIVE_FOLDER_ID'].filter((name) => !env[name]);
  if (missing.length) return json({ error: `Setup is incomplete. Missing: ${missing.join(', ')}` }, 500);

  if (pathname === '/api/login' && request.method === 'POST') return login(request, env);
  if (pathname === '/api/logout' && request.method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearedCookie(request) });
  }
  if (!(await hasSession(request, env))) return json({ error: 'Please sign in.' }, 401);

  if (/^\/api\/playlists(\/|$)/.test(pathname)) {
    const result = await playlistRoute(request, env.DB);
    if (result) return json(result.body, result.status);
  }
  if (request.method === 'GET') {
    if (pathname === '/api/tracks') {
      // Renewing the cookie here means regular listeners never have to sign in again.
      return json(await listTracks(env), 200, { 'Set-Cookie': await sessionCookie(request, env) });
    }
    const stream = /^\/api\/stream\/([\w-]{10,100})$/.exec(pathname);
    if (stream) return streamTrack(env, stream[1], request.headers.get('Range'));
  }
  return json({ error: 'Not found.' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof DriveError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  },
};
