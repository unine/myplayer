// Read-only access to one Google Drive folder through a service account.

const FILES = 'https://www.googleapis.com/drive/v3/files';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const AUDIO_NAME = /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i;
// The Workers free plan allows 50 outgoing requests per incoming request.
const MAX_LIST_CALLS = 40;
const PARENTS_PER_QUERY = 20;

export class DriveError extends Error {
  constructor(message, status = 502, code) {
    super(message);
    this.status = status;
    this.code = code; // lets the setup screens offer the right fix
  }
}

let cachedToken = null;

const NOT_A_KEY = 'That is not a Google service account key. Choose the .json file that Google downloaded when you created the key.';

export function parseServiceAccount(text) {
  let account;
  try {
    account = JSON.parse(text);
  } catch {
    throw new DriveError(NOT_A_KEY, 400);
  }
  if (!account?.client_email || !account?.private_key) {
    throw new DriveError(NOT_A_KEY, 400);
  }
  return account;
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function signedJwt(account) {
  const encoder = new TextEncoder();
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  };
  const body = [{ alg: 'RS256', typ: 'JWT' }, claims]
    .map((part) => base64url(encoder.encode(JSON.stringify(part))))
    .join('.');
  let key;
  try {
    const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
    key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    throw new DriveError('The Google key is damaged. Create a new one in Google and use that file.', 400);
  }
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

async function accessToken(env) {
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  if (cachedToken?.email === account.client_email && cachedToken.expires > Date.now()) return cachedToken.value;

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: await signedJwt(account),
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw new DriveError(`Google did not accept the key. It may have been deleted. (${data.error_description ?? data.error ?? response.status})`);
  }
  cachedToken = {
    email: account.client_email,
    value: data.access_token,
    expires: Date.now() + (data.expires_in - 120) * 1000,
  };
  return cachedToken.value;
}

/** Checks a key file with Google and returns only the parts worth keeping. */
export async function checkKey(text) {
  const { client_email, private_key } = parseServiceAccount(text);
  const key = { client_email, private_key };
  cachedToken = null; // the same account may have an older key that still works
  await accessToken({ GOOGLE_SERVICE_ACCOUNT: JSON.stringify(key) });
  return key;
}

async function driveFetch(env, url, headers = {}) {
  const send = async () => fetch(url, { headers: { ...headers, Authorization: `Bearer ${await accessToken(env)}` } });
  let response = await send();
  if (response.status === 401) {
    await response.body?.cancel();
    cachedToken = null;
    response = await send();
  }
  return response;
}

async function explain(response) {
  const error = (await response.json().catch(() => null))?.error;
  const reason = error?.errors?.[0]?.reason;
  if (reason === 'accessNotConfigured') {
    return new DriveError('Google Drive is not turned on for your Google project yet.', 502, 'drive_off');
  }
  if (response.status === 404) return new DriveError('Not found. Check that it is shared with the service account.', 404);
  if (response.status === 429 || /RateLimit|Quota/i.test(reason ?? '')) return new DriveError('Google Drive is rate limiting. Try again in a minute.', 503);
  return new DriveError(`Google Drive error ${response.status}: ${error?.message ?? 'unknown'}`);
}

/** "01. Artist - Title.mp3" -> { artist: "Artist", title: "Title" } */
export function describe(filename) {
  const name = filename
    .replace(AUDIO_NAME, '')
    .replace(/^(?:0\d[\s._-]+|\d{1,3}\s*[._-]\s+)(?=\S)/, '')
    .replace(/_/g, ' ')
    .trim();
  const split = name.indexOf(' - ');
  if (split > 0 && split + 3 < name.length) {
    return { artist: name.slice(0, split).trim(), title: name.slice(split + 3).trim() };
  }
  return { artist: '', title: name || filename };
}

/** Folders someone has shared with the service account. */
export async function sharedFolders(env) {
  const query = new URLSearchParams({
    q: `sharedWithMe = true and mimeType = '${FOLDER_TYPE}' and trashed = false`,
    fields: 'files(id,name)',
    orderBy: 'name',
    pageSize: '100',
  });
  const response = await driveFetch(env, `${FILES}?${query}`);
  if (!response.ok) throw await explain(response);
  return (await response.json()).files ?? [];
}

const isAudio = (file) => file.mimeType.startsWith('audio/') || AUDIO_NAME.test(file.name);

/** Every song in the folder and its subfolders, in natural filename order. */
export async function listTracks(env) {
  const paths = new Map([[env.DRIVE_FOLDER_ID, '']]);
  const found = [];
  let pending = [env.DRIVE_FOLDER_ID];
  let calls = 0;
  let truncated = false;

  while (pending.length && !truncated) {
    const parents = pending.slice(0, PARENTS_PER_QUERY);
    pending = pending.slice(PARENTS_PER_QUERY);
    let pageToken = '';
    do {
      if (calls++ >= MAX_LIST_CALLS) {
        truncated = true;
        break;
      }
      const query = new URLSearchParams({
        q: `(${parents.map((id) => `'${id}' in parents`).join(' or ')}) and trashed = false and (mimeType = '${FOLDER_TYPE}' or mimeType contains 'audio/' or mimeType = 'application/octet-stream')`,
        fields: 'nextPageToken,files(id,name,mimeType,size,parents)',
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) query.set('pageToken', pageToken);
      const response = await driveFetch(env, `${FILES}?${query}`);
      if (!response.ok) throw await explain(response);
      const page = await response.json();
      for (const file of page.files ?? []) {
        const parent = file.parents?.find((id) => paths.has(id));
        const path = paths.get(parent) ?? '';
        if (file.mimeType === FOLDER_TYPE) {
          if (paths.has(file.id)) continue;
          paths.set(file.id, path ? `${path} / ${file.name}` : file.name);
          pending.push(file.id);
        } else if (isAudio(file)) {
          found.push({ name: file.name, id: file.id, folder: path, size: Number(file.size) || 0, ...describe(file.name) });
        }
      }
      pageToken = page.nextPageToken ?? '';
    } while (pageToken);
  }

  const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  found.sort((a, b) => compare(a.folder, b.folder) || compare(a.name, b.name));
  return { tracks: found.map(({ name, ...track }) => track), truncated };
}

/** Streams a file, passing byte ranges through so seeking works (iOS requires this). */
export async function streamTrack(env, id, range) {
  const response = await driveFetch(env, `${FILES}/${id}?alt=media&supportsAllDrives=true`, range ? { Range: range } : {});
  if (response.status === 416) {
    await response.body?.cancel();
    return new Response(null, { status: 416, headers: { 'Content-Range': response.headers.get('Content-Range') ?? 'bytes */*' } });
  }
  if (!response.ok) throw await explain(response);

  const type = response.headers.get('Content-Type') ?? '';
  if (!type.startsWith('audio/') && !type.startsWith('application/octet-stream')) {
    await response.body?.cancel();
    throw new DriveError('That file is not audio.', 415);
  }
  const headers = new Headers({
    'Content-Type': type.startsWith('audio/') ? type : 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of ['Content-Length', 'Content-Range']) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers });
}
