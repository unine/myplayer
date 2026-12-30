import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import worker from '../src/index.js';
import { sessionCookie } from '../src/auth.js';
import { fakeD1 } from './fake-d1.js';
import { fakeGoogle, serviceAccount } from './fake-google.js';

const folder = (id, name) => ({ id, name, shared: true, parents: ['elsewhere01'], mimeType: 'application/vnd.google-apps.folder' });
const song = { id: 'song0000001', name: 'Song.mp3', parents: ['musicfolder1'], mimeType: 'audio/mpeg', data: Buffer.from('la') };
const realFetch = globalThis.fetch;
let env;
let google;
beforeEach(() => {
  env = { APP_PASSWORD: 'correct horse', DB: fakeD1() }; // exactly what a fresh deploy has
  google = fakeGoogle({ files: [folder('musicfolder1', 'Music'), folder('emptyfolder1', 'Empty'), song] });
  globalThis.fetch = google.fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

async function call(method, path, body, signedIn = true) {
  const url = `https://player.test/api${path}`;
  const headers = signedIn ? { Cookie: (await sessionCookie(new Request(url), env)).split(';')[0] } : {};
  const response = await worker.fetch(new Request(url, { method, headers, body }), env);
  return { status: response.status, ...(await response.json()) };
}
const chooseFolder = (value) => call('PUT', '/setup/folder', JSON.stringify({ folder: value }));

test('a fresh copy goes from password to playing without any other settings', async () => {
  assert.equal((await call('GET', '/tracks')).code, 'setup');
  assert.deepEqual(await call('GET', '/setup'), { status: 200, managed: false, email: null });
  assert.equal((await call('PUT', '/setup/key', serviceAccount)).email, 'player@test.iam.gserviceaccount.com');
  assert.deepEqual((await call('GET', '/setup/folders')).folders.map((f) => f.name), ['Music', 'Empty']);
  assert.equal((await call('GET', '/tracks')).code, 'setup');
  assert.equal((await chooseFolder('musicfolder1')).songs, 1);
  assert.equal((await call('GET', '/tracks')).tracks[0].title, 'Song');
});

test('setup needs the password first, and never returns the key', async () => {
  for (const [method, path] of [['GET', ''], ['PUT', '/key'], ['GET', '/folders'], ['PUT', '/folder']]) {
    assert.equal((await call(method, `/setup${path}`, method === 'PUT' ? 'x' : undefined, false)).status, 401);
  }
  await call('PUT', '/setup/key', serviceAccount);
  assert.doesNotMatch(JSON.stringify(await call('GET', '/setup')), /PRIVATE|private_key/);
});

test('wrong files are refused with a useful message and nothing is saved', async () => {
  const damaged = JSON.stringify({ ...JSON.parse(serviceAccount), private_key: '-----BEGIN PRIVATE KEY-----\nnope\n-----END PRIVATE KEY-----' });
  for (const [file, message] of [
    ['not json', /not a Google service account key/],
    ['null', /not a Google service account key/],
    ['{"installed":{"client_id":"x"}}', /not a Google service account key/],
    [damaged, /damaged/],
    ['x'.repeat(20_001), /too big/],
  ]) {
    const result = await call('PUT', '/setup/key', file);
    assert.equal(result.status, 400);
    assert.match(result.error, message);
  }
  assert.equal((await call('GET', '/setup')).email, null);
  assert.equal((await call('GET', '/setup/folders')).status, 409);
});

test('says when Google Drive is not turned on yet, and recovers once it is', async () => {
  google.driveOff = true;
  assert.equal((await call('PUT', '/setup/key', serviceAccount)).status, 200);
  assert.equal((await call('GET', '/setup/folders')).code, 'drive_off');
  google.driveOff = false;
  assert.equal((await call('GET', '/setup/folders')).folders.length, 2);
});

test('a folder can be given as a link, and must contain songs', async () => {
  await call('PUT', '/setup/key', serviceAccount);
  assert.match((await chooseFolder('https://example.com')).error, /not a Google Drive folder link/);
  assert.match((await chooseFolder(undefined)).error, /not a Google Drive folder link/);
  assert.match((await chooseFolder('emptyfolder1')).error, /no songs/);
  assert.equal((await chooseFolder('https://drive.google.com/drive/u/0/folders/musicfolder1?usp=sharing')).songs, 1);
});

test('settings given as Cloudflare secrets are used and cannot be changed from the player', async () => {
  Object.assign(env, { GOOGLE_SERVICE_ACCOUNT: serviceAccount, DRIVE_FOLDER_ID: 'musicfolder1' });
  assert.equal((await call('GET', '/tracks')).tracks.length, 1);
  assert.equal((await call('GET', '/setup')).managed, true);
  assert.equal((await call('PUT', '/setup/key', serviceAccount)).status, 409);
});

test('a missing or short password keeps the player closed', async () => {
  for (const password of [undefined, '', 'short']) {
    env.APP_PASSWORD = password;
    const result = await call('POST', '/login', JSON.stringify({ password }), false);
    assert.equal(result.status, 500);
    assert.match(result.error, /at least 10 characters/);
  }
});
