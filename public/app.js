import { buildOrder, nextId, previousId, reconcile } from './queue.js';

const $ = (id) => document.getElementById(id);
const audio = $('audio');
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
  },
};

const saved = store.get('player', {});
const state = {
  tracks: [],
  byId: new Map(),
  viewFolder: null, // null shows every song
  queueFolder: saved.queueFolder ?? null, // what auto-next runs through
  order: [],
  current: null,
  shuffle: saved.shuffle ?? false,
  repeat: saved.repeat ?? 'off', // off | all | one
};

const REPEAT_MODES = ['off', 'all', 'one'];
const PRELOAD_AFTER_SECONDS = 15; // skipping quickly through songs should not download them all
const PRELOAD_BEFORE_END_SECONDS = 40;
const PRELOAD_MAX_BYTES = 40 * 1024 * 1024;

const save = () => store.set('player', {
  id: state.current?.id,
  position: audio.currentTime || pendingSeek || 0,
  queueFolder: state.queueFolder,
  shuffle: state.shuffle,
  repeat: state.repeat,
});

/* ---------- event log ---------- */

// Kept only on this device, for problems that happen behind a locked screen. Open /#log to read it.
const events = store.get('log', []);
function log(event) {
  const time = new Date().toLocaleTimeString('en-GB');
  events.push(`${time} ${document.hidden ? 'locked' : 'open  '} ${Math.round(audio.currentTime)}s ${event}`);
  if (events.length > 200) events.shift();
  store.set('log', events);
}
for (const type of ['playing', 'pause', 'ended', 'waiting', 'stalled', 'error']) audio.addEventListener(type, () => log(type));
for (const type of ['visibilitychange', 'freeze', 'resume']) document.addEventListener(type, () => log(type));
function showLog() {
  $('log').hidden = location.hash !== '#log';
  $('log').textContent = events.join('\n') || 'Nothing logged yet.';
}
addEventListener('hashchange', showLog);

/* ---------- playback ---------- */

// Android only protects a locked web page while its media keeps playing. If that
// lapses between songs, Chrome may not claim it again from the background and the
// page is frozen seconds later. A silent loop bridges the gap.
const keepAlive = /Android/.test(navigator.userAgent) ? new Audio() : null;
if (keepAlive) {
  keepAlive.loop = true;
  fetch('/silence.mp3')
    .then((response) => response.blob())
    .then((blob) => {
      keepAlive.src = URL.createObjectURL(blob); // in memory, so looping never needs the network
      if (wantPlay) keepAlive.play().catch(() => {});
    })
    .catch(() => {});
}

let pendingSeek = 0;
let preloaded = null; // { id, url } — the next song, already downloaded
let activeBlob = null;
let retried = false;
let wantPlay = false; // browsers also report 'paused' when a song fails, so track the intent
let failedInARow = 0;
let retryTimer;

const folderIds = (folder) => state.tracks.filter((t) => folder === null || t.folder === folder).map((t) => t.id);
const upcoming = () => nextId(state.order, state.current?.id, state.repeat === 'all');

function dropPreload() {
  preloaded?.controller.abort();
  if (preloaded?.url) URL.revokeObjectURL(preloaded.url);
  preloaded = null;
}

// Must stay synchronous up to play(): with the screen locked, phones only let
// the next song start if it happens directly inside the 'ended' event.
function load(id, { play = true, position = 0, isRetry = false } = {}) {
  const track = state.byId.get(id);
  if (!track) return;
  clearTimeout(retryTimer);
  const oldBlob = activeBlob;
  activeBlob = null;
  if (preloaded?.id === id && preloaded.url) {
    activeBlob = preloaded.url;
    preloaded = null;
  } else {
    dropPreload();
  }
  state.current = track;
  retried = isRetry;
  pendingSeek = position;
  audio.src = activeBlob ?? `/api/stream/${id}`;
  log(`load ${activeBlob ? 'downloaded' : 'streaming'}`);
  if (play) start();
  else setWantPlay(false);
  if (oldBlob) URL.revokeObjectURL(oldBlob);
  showCurrent();
  save();
}

function setWantPlay(value) {
  wantPlay = value;
  if (keepAlive?.src) {
    if (!value) keepAlive.pause();
    else if (keepAlive.paused) keepAlive.play().catch(() => {});
  }
  showPlaying();
}

function stop() {
  clearTimeout(retryTimer);
  setWantPlay(false);
  audio.pause();
}

function start() {
  setWantPlay(true);
  if (audio.error && state.current) {
    load(state.current.id, { position: audio.currentTime || pendingSeek });
    return;
  }
  audio.play().catch((error) => {
    if (error.name !== 'NotAllowedError') return;
    log('play refused');
    stop();
    notify('Tap play to continue.');
  });
}

function playFromList(id) {
  state.queueFolder = state.viewFolder;
  state.order = buildOrder(folderIds(state.queueFolder), id, state.shuffle);
  failedInARow = 0;
  load(id);
}

const togglePlay = () => (wantPlay ? stop() : start());

function next() {
  const id = nextId(state.order, state.current?.id, true);
  if (id) load(id);
}

function previous() {
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  const id = previousId(state.order, state.current?.id);
  if (id) load(id);
}

// Download the next song while this one is still playing, so the change does
// not depend on the network waking up behind a locked screen.
async function preloadNext() {
  const id = upcoming();
  if (state.repeat === 'one' || !id || id === state.current.id || preloaded?.id === id) return;
  if (state.byId.get(id).size > PRELOAD_MAX_BYTES) return;
  dropPreload();
  const entry = { id, url: null, controller: new AbortController() };
  preloaded = entry;
  try {
    const response = await fetch(`/api/stream/${id}`, { signal: entry.controller.signal });
    if (!response.ok) return;
    const blob = await response.blob();
    if (preloaded === entry) entry.url = URL.createObjectURL(blob);
  } catch { /* the song will stream normally instead */ }
}

audio.addEventListener('ended', () => {
  if (state.repeat === 'one') {
    audio.currentTime = 0;
    start();
    return;
  }
  const id = upcoming();
  if (id === state.current.id) {
    audio.currentTime = 0;
    start();
  } else if (id) {
    load(id);
  } else {
    stop();
  }
});

audio.addEventListener('error', () => {
  if (!state.current || !audio.getAttribute('src')) return;
  const { id } = state.current;
  if (!wantPlay) return; // nothing was interrupted; pressing play reloads it
  const position = audio.currentTime || pendingSeek;
  if (!retried) {
    retryTimer = setTimeout(() => load(id, { position, isRetry: true }), 1500);
    return;
  }
  failedInARow++;
  recover(id);
});

async function recover(id) {
  const response = await fetch('/api/tracks').catch(() => null);
  if (state.current?.id !== id || !wantPlay) return; // paused, or another song was picked meanwhile
  if (response?.status === 401) return showLogin();
  if (!response || failedInARow >= 3) {
    stop();
    return notify(response
      ? 'Several songs failed to play. Check Google Drive, then try again.'
      : 'No connection. Press play when you are back online.');
  }
  notify(`Skipped "${state.current.title}" because it would not play.`);
  const following = upcoming();
  if (following && following !== id) load(following);
  else stop();
}

audio.addEventListener('loadedmetadata', () => {
  if (pendingSeek) audio.currentTime = pendingSeek;
  pendingSeek = 0;
  showTime();
});

let lastSave = 0;
audio.addEventListener('timeupdate', () => {
  showTime();
  if (audio.currentTime > 1 && !audio.paused) failedInARow = 0;
  const remaining = audio.duration - audio.currentTime;
  if (!audio.paused && (audio.currentTime > PRELOAD_AFTER_SECONDS || remaining < PRELOAD_BEFORE_END_SECONDS)) preloadNext();
  if (Date.now() - lastSave > 5000) {
    lastSave = Date.now();
    save();
  }
});
// Something outside the page, such as a call ending, can start playback too.
audio.addEventListener('play', () => { if (!wantPlay) setWantPlay(true); });
audio.addEventListener('pause', () => {
  // A pause at the end of a song or after an error is not the listener's doing.
  if (audio.paused && !audio.error && !audio.ended) setWantPlay(false);
  save();
});
addEventListener('pagehide', () => state.current && save());

if ('mediaSession' in navigator) {
  const actions = {
    play: start,
    pause: stop,
    previoustrack: previous,
    nexttrack: next,
    seekto: ({ seekTime }) => { audio.currentTime = seekTime; },
  };
  for (const [name, handler] of Object.entries(actions)) {
    try { navigator.mediaSession.setActionHandler(name, handler); } catch { /* not supported here */ }
  }
}

/* ---------- display ---------- */

const clock = (seconds) => {
  const s = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

let noticeTimer;
function notify(message) {
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 6000);
}

let scrubbing = false;
function showTime() {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  $('duration').textContent = clock(duration);
  $('seek').max = Math.max(1, Math.floor(duration));
  if (!scrubbing) {
    const position = pendingSeek || audio.currentTime;
    $('seek').value = position;
    $('elapsed').textContent = clock(position);
    $('seek').setAttribute('aria-valuetext', `${clock(position)} of ${clock(duration)}`);
  }
  if (duration && 'mediaSession' in navigator) {
    navigator.mediaSession.setPositionState?.({ duration, position: Math.min(audio.currentTime, duration), playbackRate: 1 });
  }
}

function showPlaying() {
  const playing = wantPlay;
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  $('play').querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
  $('list').classList.toggle('playing', playing);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}

function showCurrent() {
  const { title, artist, folder, id } = state.current;
  $('player').hidden = false;
  $('now-title').textContent = title;
  $('now-artist').textContent = artist || folder || 'Google Drive';
  document.title = `${title} · My Player`;
  $('list').querySelector('.current')?.classList.remove('current');
  $('list').querySelector(`[data-id="${id}"]`)?.classList.add('current');
  showTime();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: artist || 'My Player',
      album: folder,
      artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }
}

function showModes() {
  $('shuffle').setAttribute('aria-pressed', state.shuffle);
  $('repeat').setAttribute('aria-pressed', state.repeat !== 'off');
  $('repeat').setAttribute('aria-label', `Repeat: ${state.repeat}`);
  $('repeat').querySelector('b').hidden = state.repeat !== 'one';
}

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

function showFolders() {
  const folders = [...new Set(state.tracks.map((t) => t.folder))].filter(Boolean);
  if (state.viewFolder !== null && !folders.includes(state.viewFolder)) state.viewFolder = null;
  $('folders').hidden = folders.length === 0;
  $('folders').replaceChildren(...[null, ...folders].map((folder) => {
    const button = element('button', '', folder ?? 'All songs');
    button.type = 'button';
    button.setAttribute('aria-pressed', folder === state.viewFolder);
    button.addEventListener('click', () => {
      state.viewFolder = folder;
      for (const other of $('folders').children) other.setAttribute('aria-pressed', other === button);
      showList();
      scrollTo(0, 0);
    });
    return button;
  }));
}

function showList() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = state.tracks.filter((t) => {
    if (state.viewFolder !== null && t.folder !== state.viewFolder) return false;
    const text = `${t.title} ${t.artist} ${t.folder}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  $('list').replaceChildren(...visible.map((track) => {
    const item = element('li');
    const button = element('button', track.id === state.current?.id ? 'current' : '');
    button.type = 'button';
    button.dataset.id = track.id;
    const text = element('span', 'text');
    text.append(element('span', 'title', track.title));
    const detail = [track.artist, state.viewFolder === null && track.folder].filter(Boolean).join(' · ');
    if (detail) text.append(element('span', 'artist', detail));
    const bars = element('span', 'bars');
    bars.append(element('i'), element('i'), element('i'));
    button.append(text, bars);
    item.append(button);
    return item;
  }));
  $('count').textContent = `${state.tracks.length} ${state.tracks.length === 1 ? 'song' : 'songs'}`;
  $('empty').hidden = visible.length > 0;
  $('empty').textContent = words.length
    ? 'No songs match that search.'
    : 'No songs here yet. Add MP3s to your Drive folder, then tap refresh.';
}

/* ---------- library and sign-in ---------- */

function setTracks(tracks) {
  state.tracks = tracks;
  state.byId = new Map(tracks.map((t) => [t.id, t]));
  if (state.queueFolder !== null && !tracks.some((t) => t.folder === state.queueFolder)) state.queueFolder = null;
  const ids = folderIds(state.queueFolder);
  if (state.current) {
    state.order = reconcile(state.order, ids, state.shuffle);
  } else if (state.byId.has(saved.id)) {
    state.order = buildOrder(ids, saved.id, state.shuffle);
    load(saved.id, { play: false, position: saved.position ?? 0 });
  }
  showFolders();
  showList();
}

function loadFailed(message) {
  notify(message);
  if (state.tracks.length) return;
  // Nothing to show yet, so keep the reason on screen.
  showApp();
  $('empty').hidden = false;
  $('empty').textContent = `${message} Tap refresh to try again.`;
}

async function refresh() {
  $('refresh').classList.add('busy');
  try {
    const response = await fetch('/api/tracks');
    if (response.status === 401) return showLogin();
    const data = await response.json();
    if (!response.ok) return loadFailed(data.error);
    store.set('tracks', data.tracks);
    showApp();
    setTracks(data.tracks);
    if (data.truncated) notify('Your Drive folder is very large, so some songs are not listed.');
  } catch {
    loadFailed('Could not reach the server. Check your connection.');
  } finally {
    $('refresh').classList.remove('busy');
  }
}

function showApp() {
  $('login').hidden = true;
  $('app').hidden = false;
}

function showLogin() {
  stop();
  $('app').hidden = true;
  $('login').hidden = false;
  $('password').focus();
}

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('login-error').textContent = '';
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: $('password').value }),
    });
    if (!response.ok) {
      $('login-error').textContent = (await response.json()).error;
      return;
    }
    $('password').value = '';
    showApp();
    refresh();
  } catch {
    $('login-error').textContent = 'Could not reach the server.';
  }
});

$('logout').addEventListener('click', async () => {
  stop();
  const response = await fetch('/api/logout', { method: 'POST' }).catch(() => null);
  if (!response?.ok) return notify('Could not sign out. Check your connection.');
  localStorage.clear();
  state.current = null;
  location.reload();
});

$('refresh').addEventListener('click', refresh);
$('search').addEventListener('input', showList);
$('list').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.id === state.current?.id && state.queueFolder === state.viewFolder) togglePlay();
  else playFromList(button.dataset.id);
});
$('play').addEventListener('click', togglePlay);
$('next').addEventListener('click', next);
$('prev').addEventListener('click', previous);
$('shuffle').addEventListener('click', () => {
  state.shuffle = !state.shuffle;
  state.order = buildOrder(folderIds(state.queueFolder), state.current?.id, state.shuffle);
  showModes();
  save();
});
$('repeat').addEventListener('click', () => {
  state.repeat = REPEAT_MODES[(REPEAT_MODES.indexOf(state.repeat) + 1) % REPEAT_MODES.length];
  showModes();
  save();
});
$('seek').addEventListener('input', () => {
  scrubbing = true;
  $('elapsed').textContent = clock($('seek').value);
});
$('seek').addEventListener('change', () => {
  scrubbing = false;
  audio.currentTime = Number($('seek').value);
});

showModes();
showLog();
const cachedTracks = store.get('tracks', null);
if (cachedTracks) {
  // Show the last known library at once; refresh() corrects it.
  showApp();
  setTracks(cachedTracks);
}
refresh();
