import { clearedCookie, hasSession, passwordMatches, sessionCookie } from './auth.js';
import { database, loadConfig } from './db.js';
import { DriveError, listTracks, streamTrack } from './drive.js';
import { playlistRoute } from './playlists.js';
import { setupRoute } from './setup.js';

const MIN_PASSWORD = 10;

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
  if ((env.APP_PASSWORD ?? '').length < MIN_PASSWORD) {
    return json({
      error: `This player needs a password of at least ${MIN_PASSWORD} characters. In the Cloudflare dashboard, open this Worker, then Settings, then Variables and Secrets, and set APP_PASSWORD.`,
    }, 500);
  }

  if (pathname === '/api/login' && request.method === 'POST') return login(request, env);
  if (pathname === '/api/logout' && request.method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearedCookie(request) });
  }
  if (!(await hasSession(request, env))) return json({ error: 'Please sign in.' }, 401);

  if (/^\/api\/playlists(\/|$)/.test(pathname)) {
    const result = await playlistRoute(request, await database(env));
    if (result) return json(result.body, result.status);
  }
  if (/^\/api\/setup(\/|$)/.test(pathname)) {
    const result = await setupRoute(request, env);
    if (result) return json(result);
  }
  if (request.method === 'GET') {
    const config = await loadConfig(env);
    if (pathname === '/api/tracks') {
      if (!config.GOOGLE_SERVICE_ACCOUNT || !config.DRIVE_FOLDER_ID) return json({ error: 'Setup is not finished.', code: 'setup' }, 409);
      // Renewing the cookie here means regular listeners never have to sign in again.
      return json({ ...(await listTracks(config)), managed: config.managed }, 200, { 'Set-Cookie': await sessionCookie(request, env) });
    }
    const stream = /^\/api\/stream\/([\w-]{10,100})$/.exec(pathname);
    if (stream) return streamTrack(config, stream[1], request.headers.get('Range'));
  }
  return json({ error: 'Not found.' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof DriveError) return json({ error: error.message, code: error.code }, error.status);
      console.error(error);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  },
};
