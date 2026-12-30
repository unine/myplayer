// Favourites and playlists, stored in D1. Favourites is a playlist that always exists.

const FAVOURITES = 'favourites';
const PLAYLIST_ID = /^(favourites|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const TRACK_ID = /^[\w-]{10,100}$/;
const MAX_NAME = 60;
const MAX_PLAYLISTS = 100;

const problem = (status, error) => ({ status, body: { error } });
const done = { status: 200, body: { ok: true } };

function cleanName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= MAX_NAME ? name : null;
}

async function list(db) {
  const [playlists, entries] = await db.batch([
    db.prepare('SELECT id, name FROM playlists ORDER BY created_at, rowid'),
    db.prepare('SELECT playlist_id, track_id FROM playlist_tracks ORDER BY rowid'),
  ]);
  const byId = new Map(playlists.results.map(({ id, name }) => [id, { id, name, trackIds: [] }]));
  for (const entry of entries.results) byId.get(entry.playlist_id)?.trackIds.push(entry.track_id);
  return { status: 200, body: { playlists: [...byId.values()] } };
}

async function create(db, { id, name: rawName }) {
  const name = cleanName(rawName);
  if (!name) return problem(400, `Give the playlist a name of up to ${MAX_NAME} characters.`);
  if (!PLAYLIST_ID.test(id) || id === FAVOURITES) return problem(400, 'Invalid playlist.');
  const result = await db
    .prepare('INSERT INTO playlists (id, name, created_at) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM playlists) <= ?4')
    .bind(id, name, Date.now(), MAX_PLAYLISTS)
    .run();
  return result.meta.changes ? done : problem(400, `You can have up to ${MAX_PLAYLISTS} playlists.`);
}

async function rename(db, id, { name: rawName }) {
  const name = cleanName(rawName);
  if (!name) return problem(400, `Give the playlist a name of up to ${MAX_NAME} characters.`);
  const result = await db.prepare('UPDATE playlists SET name = ?1 WHERE id = ?2').bind(name, id).run();
  return result.meta.changes ? done : problem(404, 'That playlist no longer exists.');
}

async function remove(db, id) {
  await db.batch([
    db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?1').bind(id),
    db.prepare('DELETE FROM playlists WHERE id = ?1').bind(id),
  ]);
  return done;
}

async function addTrack(db, id, trackId) {
  const playlist = await db.prepare('SELECT id FROM playlists WHERE id = ?1').bind(id).first();
  if (!playlist) return problem(404, 'That playlist no longer exists.');
  await db.prepare('INSERT INTO playlist_tracks (playlist_id, track_id) VALUES (?1, ?2) ON CONFLICT DO NOTHING').bind(id, trackId).run();
  return done;
}

async function removeTrack(db, id, trackId) {
  await db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?1 AND track_id = ?2').bind(id, trackId).run();
  return done;
}

/** Handles /api/playlists[/:id[/tracks/:trackId]]. Returns null when nothing matches. */
export async function playlistRoute(request, db) {
  const [id, tracks, trackId, ...extra] = new URL(request.url).pathname.split('/').slice(3);
  const { method } = request;
  const body = async () => (await request.json().catch(() => null)) ?? {};

  if (id === undefined) {
    if (method === 'GET') return list(db);
    if (method === 'POST') return create(db, await body());
    return null;
  }
  if (!PLAYLIST_ID.test(id) || extra.length) return null;
  if (tracks === undefined) {
    if (id === FAVOURITES) return null;
    if (method === 'PATCH') return rename(db, id, await body());
    if (method === 'DELETE') return remove(db, id);
    return null;
  }
  if (tracks !== 'tracks' || !TRACK_ID.test(trackId ?? '')) return null;
  if (method === 'PUT') return addTrack(db, id, trackId);
  if (method === 'DELETE') return removeTrack(db, id, trackId);
  return null;
}
