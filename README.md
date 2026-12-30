# My Player

**English** · [ภาษาไทย](README.th.md)

Play the music in your Google Drive like a real music app. Songs follow each other by themselves, even with your phone locked.

<p>
  <img src="docs/player.png" width="260" alt="The player with a list of songs">
  <img src="docs/folders.png" width="260" alt="Choosing a playlist or folder">
</p>

- Playlists, favourites, shuffle, repeat and search
- Lock screen controls and a sleep timer
- Each folder in your Drive works as a playlist
- Your files stay in your own Google Drive, behind your own password

You get your own private copy. It runs on free accounts, and you do not need to write code or use a terminal.

## Set it up

You need a Google account with music in Google Drive, a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and a free [GitHub account](https://github.com/signup). A computer makes this easier; afterwards you only need your phone.

### 1. Make your copy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/unine/myplayer)

Press the button and sign in when asked. Choose a password of **at least 10 characters** in the `APP_PASSWORD` box, keep everything else as it is, and deploy. When it finishes, open the address it gives you. It ends in `workers.dev`.

### 2. Follow the steps in your player

Sign in with your password. The player then walks you through getting a free key from Google and sharing your music folder. It checks each step and tells you what to fix if something is wrong.

### 3. Put it on your phone

Open the same address on your phone, sign in, and choose **Add to Home screen** or **Install** from the browser menu.

## Using it

- **Add songs:** put them in your Drive folder, then tap the round arrow in the player.
- **Favourites:** tap the heart while a song plays.
- **Playlists:** tap the three dots next to a song. Auto-next stays inside the list you started from.
- **Folders:** the button under the search box switches between all songs, playlists and Drive folders.
- **Sleep timer:** tap the moon.
- **Artist names:** files named `Artist - Title.mp3` show both.

It plays MP3, M4A, AAC, OGG, Opus, FLAC and WAV files, as long as your phone's browser can.

## Questions

**Does it cost anything?** Not for normal personal use. Cloudflare's free plan allows 100,000 requests a day, and a song usually needs only a few.

**Who can hear my music?** Only people with your password. The Google key can only read what you share with it, and it is kept in your own Cloudflare account.

**I forgot my password.** In the [Cloudflare dashboard](https://dash.cloudflare.com), open your player, then **Settings**, then **Variables and Secrets**. Change `APP_PASSWORD`. This signs out every device.

**How do I use a different folder?** In the player, open settings (top right) and choose **Change music folder**.

**Google will not let me create a key.** Work and school accounts often block this. Use a personal Google account.

**Music stops when my phone is locked.** On Android, set Chrome's battery use to **Unrestricted**. If it still happens, add `/#log` to your player's address in the same browser to see what happened, and include that in your report. iPhone has not been tested.

**How do I get new versions?** Your copy does not update by itself. For now, bring changes over from this page through GitHub.

**How do I remove it?** Delete the Worker and its database in Cloudflare, delete the project in Google Cloud, and stop sharing the folder.

Only use it with music you have the right to play.

## For developers

A Cloudflare Worker (`src/`) lists and streams the Drive folder through a service account; the page (`public/`) is plain JavaScript with no build step. The Thai text for sign-in and setup is in `public/i18n.js`. Playlists and settings are in D1, and tables are created on first use.

```
npm install
echo "APP_PASSWORD='choose a password'" > .dev.vars
npm run dev      # http://localhost:8787
npm test         # uses a fake Google Drive and database
npm run deploy
```

The secrets `GOOGLE_SERVICE_ACCOUNT` (the key file's JSON) and `DRIVE_FOLDER_ID` replace the guided setup when both are set. Never commit `.dev.vars` or a Google key.

[MIT licence](LICENSE)
