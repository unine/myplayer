import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import worker from '../src/index.js';
import { sessionCookie } from '../src/auth.js';
import { describe } from '../src/drive.js';
import { fakeGoogle, serviceAccount } from './fake-google.js';

const ROOT = 'rootfolder01';
const env = { APP_PASSWORD: 'correct horse', GOOGLE_SERVICE_ACCOUNT: serviceAccount, DRIVE_FOLDER_ID: ROOT };
const audio = (id, name, parent = ROOT, mimeType = 'audio/mpeg') => ({ id, name, parents: [parent], mimeType, data: Buffer.from(`sound of ${name}`) });
const folder = (id, name, parent = ROOT) => ({ id, name, parents: [parent], mimeType: 'application/vnd.google-apps.folder' });
const files = [
  audio('song0000010', '10. Late.mp3'),
  audio('song0000002', '2. Potato - รักแท้ดูแลไม่ได้.mp3'),
  folder('folderrock1', 'Rock'),
  folder('folderlive1', 'Live', 'folderrock1'),
  audio('song0000003', 'Loud.mp3', 'folderrock1'),
  audio('song0000004', 'Encore.mp3', 'folderlive1', 'application/octet-stream'),
  audio('notes000001', 'backup.zip', ROOT, 'application/octet-stream'),
  audio('page0000001', 'page.html', ROOT, 'text/html'),
];

const realFetch = globalThis.fetch;
let google;
const use = (options) => { google = fakeGoogle(options); globalThis.fetch = google.fetch; };
beforeEach(() => use({ files }));
afterEach(() => { globalThis.fetch = realFetch; });

const call = (path, init) => worker.fetch(new Request(`https://player.test${path}`, init), env);
const signIn = (password) => call('/api/login', { method: 'POST', body: JSON.stringify({ password }) });
async function signedIn(path, headers = {}) {
  const cookie = (await signIn('correct horse')).headers.get('Set-Cookie').split(';')[0];
  return call(path, { headers: { ...headers, Cookie: cookie } });
}

test('songs and streams are refused without a valid session', async () => {
  assert.equal((await call('/api/tracks')).status, 401);
  assert.equal((await call('/api/stream/song0000002')).status, 401);
  const forged = `session=9999999999.${'0'.repeat(64)}`;
  assert.equal((await call('/api/tracks', { headers: { Cookie: forged } })).status, 401);
  assert.equal(google.requests.length, 0);
});

test('login accepts only the right password and sets a protected cookie', async () => {
  assert.equal((await signIn('wrong')).status, 401);
  assert.equal((await signIn(undefined)).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', body: 'junk' })).status, 401);
  const response = await signIn('correct horse');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax; .*Secure/);
});

test('sessions expire and end when the password changes', async () => {
  const request = new Request('https://player.test/');
  const day = 86400000;
  const old = (await sessionCookie(request, env, Date.now() - 91 * day)).split(';')[0];
  assert.equal((await call('/api/tracks', { headers: { Cookie: old } })).status, 401);
  const otherPassword = (await sessionCookie(request, { ...env, APP_PASSWORD: 'previous one' })).split(';')[0];
  assert.equal((await call('/api/tracks', { headers: { Cookie: otherPassword } })).status, 401);
});

test('login is refused once the rate limit is hit', async () => {
  const limited = { ...env, LOGIN_LIMITER: { limit: async () => ({ success: false }) } };
  const request = new Request('https://player.test/api/login', { method: 'POST', body: '{"password":"correct horse"}' });
  assert.equal((await worker.fetch(request, limited)).status, 429);
});

test('lists audio from subfolders in natural order, and nothing else', async () => {
  const { tracks, truncated } = await (await signedIn('/api/tracks')).json();
  assert.equal(truncated, false);
  assert.deepEqual(tracks.map((t) => [t.folder, t.artist, t.title]), [
    ['', 'Potato', 'รักแท้ดูแลไม่ได้'],
    ['', '', 'Late'],
    ['Rock', '', 'Loud'],
    ['Rock / Live', '', 'Encore'],
  ]);
  assert.ok(tracks[0].size > 0);
});

test('follows every page of a long listing', async () => {
  use({ files, pageSize: 2 });
  assert.equal((await (await signedIn('/api/tracks')).json()).tracks.length, 4);
});

test('stays under the free plan request limit and says so', async () => {
  use({ files: Array.from({ length: 100 }, (_, i) => audio(`many${String(i).padStart(8, '0')}`, `${i}.mp3`)), pageSize: 1 });
  const { tracks, truncated } = await (await signedIn('/api/tracks')).json();
  assert.equal(truncated, true);
  assert.equal(tracks.length, 40);
  assert.ok(google.requests.length < 50);
});

test('streams whole files and byte ranges', async () => {
  const whole = await signedIn('/api/stream/song0000003');
  assert.equal(whole.status, 200);
  assert.equal(await whole.text(), 'sound of Loud.mp3');
  const part = await signedIn('/api/stream/song0000003', { Range: 'bytes=9-12' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 9-12/17');
  assert.equal(await part.text(), 'Loud');
  assert.equal((await signedIn('/api/stream/song0000003', { Range: 'bytes=999-' })).status, 416);
});

test('refuses files that are not audio, and reports missing ones', async () => {
  assert.equal((await signedIn('/api/stream/page0000001')).status, 415);
  assert.equal((await signedIn('/api/stream/doesnotexist')).status, 404);
});

test('gets a new Google token when the old one is rejected', async () => {
  await signedIn('/api/tracks');
  google.validToken = 'revoked';
  assert.equal((await signedIn('/api/tracks')).status, 200);
});

test('reads artist and title from filenames', () => {
  assert.deepEqual(describe('01 Artist - Song.mp3'), { artist: 'Artist', title: 'Song' });
  assert.deepEqual(describe('50 Cent - In Da Club.mp3'), { artist: '50 Cent', title: 'In Da Club' });
  assert.deepEqual(describe('3. my_song.mp3'), { artist: '', title: 'my song' });
  assert.deepEqual(describe('1999.mp3'), { artist: '', title: '1999' });
});
