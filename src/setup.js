// The guided setup screens: check the Google key, find the shared folder, save both.
import { loadConfig, saveSetting } from './db.js';
import { DriveError, checkKey, listTracks, parseServiceAccount, sharedFolders } from './drive.js';

const MAX_KEY_BYTES = 20_000;

/** Handles /api/setup[/key|/folders|/folder]. Returns null when nothing matches. */
export async function setupRoute(request, env) {
  const step = new URL(request.url).pathname.slice('/api/setup'.length);
  const config = await loadConfig(env);

  if (request.method === 'GET' && step === '') {
    const account = config.GOOGLE_SERVICE_ACCOUNT ? parseServiceAccount(config.GOOGLE_SERVICE_ACCOUNT) : null;
    return { managed: config.managed, email: account?.client_email ?? null };
  }
  if (config.managed) throw new DriveError('This player is set up with Cloudflare secrets. Change them in the Cloudflare dashboard.', 409);

  if (request.method === 'PUT' && step === '/key') {
    const text = await request.text();
    if (text.length > MAX_KEY_BYTES) throw new DriveError('That file is too big to be a Google key.', 400);
    const key = await checkKey(text);
    await saveSetting(env, 'google_key', JSON.stringify(key));
    return { email: key.client_email };
  }
  if (!config.GOOGLE_SERVICE_ACCOUNT) throw new DriveError('Add your Google key first.', 409);

  if (request.method === 'GET' && step === '/folders') return { folders: await sharedFolders(config) };
  if (request.method === 'PUT' && step === '/folder') {
    const { folder } = (await request.json().catch(() => null)) ?? {};
    const id = /\/folders\/([\w-]{10,100})/.exec(folder)?.[1] ?? /^[\w-]{10,100}$/.exec(folder)?.[0];
    if (!id) throw new DriveError('That is not a Google Drive folder link.', 400);
    const { tracks } = await listTracks({ ...config, DRIVE_FOLDER_ID: id });
    if (!tracks.length) throw new DriveError('There are no songs in that folder. Add some audio files to it, then try again.', 400);
    await saveSetting(env, 'folder_id', id);
    return { songs: tracks.length };
  }
  return null;
}
