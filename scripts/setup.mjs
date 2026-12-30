// Asks for the three settings, checks them against Google Drive, and saves them
// to .dev.vars. Run with: npm run setup
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { listTracks, parseServiceAccount } from '../src/drive.js';

const prompt = createInterface({ input: process.stdin, output: process.stdout });

async function ask(question, check) {
  for (;;) {
    const answer = (await prompt.question(question)).trim();
    try {
      return await check(answer);
    } catch (error) {
      console.log(`  ${error.message}\n`);
    }
  }
}

const account = await ask('Path to the Google key file (.json), you can drag it here:\n> ', async (path) => {
  const { client_email, private_key } = parseServiceAccount(await readFile(path.replace(/^&\s*/, '').replace(/^["']|["']$/g, ''), 'utf8'));
  return JSON.stringify({ client_email, private_key });
});
console.log(`\nShare your music folder (Viewer) with this address:\n  ${JSON.parse(account).client_email}\n`);

const folder = await ask('Then paste the link to that Drive folder:\n> ', async (link) => {
  const id = /\/folders\/([\w-]{10,})/.exec(link)?.[1] ?? /^[\w-]{10,}$/.exec(link)?.[0];
  if (!id) throw new Error('That does not look like a Drive folder link (…/drive/folders/…).');
  console.log('  Checking Google Drive…');
  const { tracks } = await listTracks({ GOOGLE_SERVICE_ACCOUNT: account, DRIVE_FOLDER_ID: id });
  if (!tracks.length) throw new Error('No songs found. Check that the folder is shared with the address above and has audio files in it.');
  console.log(`  Found ${tracks.length} songs, for example: ${tracks.slice(0, 3).map((t) => t.title).join(', ')}\n`);
  return id;
});

const password = await ask('Choose a password for the player (at least 10 characters):\n> ', async (text) => {
  if (text.length < 10) throw new Error('Use at least 10 characters.');
  if (/['"`\\$]/.test(text)) throw new Error('Please avoid quotes, \\ and $.');
  return text;
});

await writeFile('.dev.vars', `APP_PASSWORD='${password}'\nDRIVE_FOLDER_ID='${folder}'\nGOOGLE_SERVICE_ACCOUNT='${account}'\n`);
prompt.close();
console.log('\nSaved to .dev.vars (keep this file private). Next: npm run deploy');
