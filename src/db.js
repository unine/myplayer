// The player's own small database: playlists, and what the setup screens saved.
// Tables are created on first use, so a fresh copy needs no database commands.

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS playlists (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)',
  // Songs are Google Drive file ids. They play in the order they were added (rowid).
  `CREATE TABLE IF NOT EXISTS playlist_tracks (
    playlist_id TEXT NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
    track_id TEXT NOT NULL,
    UNIQUE (playlist_id, track_id)
  )`,
  'CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)',
  "INSERT OR IGNORE INTO playlists (id, name, created_at) VALUES ('favourites', 'Favourites', 0)",
];

const ready = new WeakSet();

export async function database(env) {
  if (!ready.has(env.DB)) {
    await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
    ready.add(env.DB);
  }
  return env.DB;
}

/** Google key and music folder: Worker secrets win over what the setup screens saved. */
export async function loadConfig(env) {
  const managed = Boolean(env.GOOGLE_SERVICE_ACCOUNT && env.DRIVE_FOLDER_ID);
  if (managed) return { managed, GOOGLE_SERVICE_ACCOUNT: env.GOOGLE_SERVICE_ACCOUNT, DRIVE_FOLDER_ID: env.DRIVE_FOLDER_ID };
  const { results } = await (await database(env)).prepare('SELECT name, value FROM settings').all();
  const saved = Object.fromEntries(results.map(({ name, value }) => [name, value]));
  return { managed, GOOGLE_SERVICE_ACCOUNT: saved.google_key, DRIVE_FOLDER_ID: saved.folder_id };
}

export async function saveSetting(env, name, value) {
  await (await database(env))
    .prepare('INSERT INTO settings (name, value) VALUES (?1, ?2) ON CONFLICT (name) DO UPDATE SET value = excluded.value')
    .bind(name, value)
    .run();
}
