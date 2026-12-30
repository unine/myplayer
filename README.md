# My Player

A private web player for the audio files in one Google Drive folder. It runs on a free Cloudflare account; the files stay in Drive.

## Set up (once)

**1. Google key** at <https://console.cloud.google.com>

1. Create a project (any name). No billing account is needed.
2. Search for **Google Drive API** and press **Enable**.
3. Go to **IAM & Admin → Service Accounts → Create service account**. Any name works; skip the optional role steps.
4. Open the new account → **Keys → Add key → Create new key → JSON**. A file downloads. Treat it like a password.

**2. Connect the player** in this folder:

```
npm install
npm run setup
```

It shows an email address. In Google Drive, share your music folder with that address as **Viewer**, then paste the folder link. Setup lists a few of your songs to prove it works.

**3. Put it online**

```
npx wrangler login
npm run deploy
```

The first deploy may ask you to choose a `workers.dev` name. It then prints your player's address. Open it on your phone, sign in, and use **Add to Home Screen**.

## Everyday use

- **Add or remove songs:** change the Drive folder, then tap refresh in the player.
- **Favourites:** tap the heart while a song plays.
- **Playlists:** tap the three dots next to a song, then pick a playlist or create one. Auto-next stays inside the list you started from. The button under the search box switches between all songs, playlists and Drive subfolders.
- **Sleep timer:** tap the moon. The music fades out after 15, 30 or 60 minutes, or stops at the end of the song.
- **Artist names:** files named `Artist - Title.mp3` show both.
- **Change the password:** run `npm run setup` and `npm run deploy` again. This signs out every device.

## Development

`npm run dev` runs it locally with your real Drive folder. `npm test` runs the tests, which use a fake Google Drive.

`.dev.vars` holds your secrets. It is ignored by git; never share it.

If music stops behind a locked screen, open `/#log` on the player's address in the same phone browser. It shows the last 200 playback events, stored only on that phone.
