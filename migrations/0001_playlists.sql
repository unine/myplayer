CREATE TABLE playlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Songs are Google Drive file ids. They play in the order they were added (rowid).
CREATE TABLE playlist_tracks (
  playlist_id TEXT NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
  track_id TEXT NOT NULL,
  UNIQUE (playlist_id, track_id)
);

INSERT INTO playlists (id, name, created_at) VALUES ('favourites', 'Favourites', 0);
