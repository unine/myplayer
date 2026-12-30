import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import worker from '../src/index.js';
import { sessionCookie } from '../src/auth.js';
import { fakeD1 } from './fake-d1.js';

const ID = '11111111-2222-4333-8444-555555555555';
const SONG = 'song0000001';
const OTHER = 'song0000002';
let env;
beforeEach(() => { env = { APP_PASSWORD: 'correct horse', GOOGLE_SERVICE_ACCOUNT: '{}', DRIVE_FOLDER_ID: 'rootfolder01', DB: fakeD1() }; });

async function call(method, path = '', body, signedIn = true) {
  const url = `https://player.test/api/playlists${path}`;
  const headers = signedIn ? { Cookie: (await sessionCookie(new Request(url), env)).split(';')[0] } : {};
  const response = await worker.fetch(new Request(url, { method, headers, body: body && JSON.stringify(body) }), env);
  return { status: response.status, ...(await response.json()) };
}
const contents = async () => (await call('GET')).playlists.map((p) => [p.name, ...p.trackIds]);

test('playlists need a session', async () => {
  assert.equal((await call('GET', '', undefined, false)).status, 401);
  assert.equal((await call('PUT', `/favourites/tracks/${SONG}`, undefined, false)).status, 401);
  assert.deepEqual(await contents(), [['Favourites']]);
});

test('songs keep the order they were added, without duplicates', async () => {
  for (const song of [OTHER, SONG, OTHER]) assert.equal((await call('PUT', `/favourites/tracks/${song}`)).status, 200);
  assert.deepEqual(await contents(), [['Favourites', OTHER, SONG]]);
  await call('DELETE', `/favourites/tracks/${OTHER}`);
  assert.deepEqual(await contents(), [['Favourites', SONG]]);
});

test('a playlist can be created, filled, renamed and deleted', async () => {
  assert.equal((await call('POST', '', { id: ID, name: '  เพลงขับรถ ' })).status, 200);
  await call('PUT', `/${ID}/tracks/${SONG}`);
  assert.deepEqual(await contents(), [['Favourites'], ['เพลงขับรถ', SONG]]);
  assert.equal((await call('PATCH', `/${ID}`, { name: 'Driving' })).status, 200);
  assert.deepEqual(await contents(), [['Favourites'], ['Driving', SONG]]);
  assert.equal((await call('DELETE', `/${ID}`)).status, 200);
  assert.deepEqual(await contents(), [['Favourites']]);
  assert.equal((await call('PUT', `/${ID}/tracks/${SONG}`)).status, 404);
});

test('bad input is refused', async () => {
  for (const name of ['', '   ', 'x'.repeat(61), 5, undefined]) assert.equal((await call('POST', '', { id: ID, name })).status, 400);
  assert.equal((await call('POST', '', { id: 'favourites', name: 'Mine' })).status, 400);
  assert.equal((await call('PATCH', `/${ID}`, { name: 'Nope' })).status, 404);
  assert.equal((await call('PUT', '/favourites/tracks/x')).status, 404);
});

test('Favourites cannot be renamed or deleted', async () => {
  assert.equal((await call('PATCH', '/favourites', { name: 'Gone' })).status, 404);
  assert.equal((await call('DELETE', '/favourites')).status, 404);
  assert.deepEqual(await contents(), [['Favourites']]);
});
