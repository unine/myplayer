import { FAVOURITES, createPlaylists } from './playlists.js';
import { say, startLanguage, t } from './i18n.js';
import { buildOrder, nextId, previousId, reconcile } from './queue.js';
import { createSetup } from './setup.js';
import { createSleepTimer } from './sleep.js';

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
// A view is 'all', 'folder:<path>' or 'playlist:<id>'.
const state = {
  tracks: [],
  byId: new Map(),
  view: 'all', // what the list shows
  queueView: saved.queueView ?? 'all', // what auto-next runs through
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
  queueView: state.queueView,
  shuffle: state.shuffle,
  repeat: state.repeat,
});

const sleep = createSleepTimer();
const playlists = createPlaylists({
  initial: store.get('playlists', [{ id: FAVOURITES, name: 'Favourites', trackIds: [] }]),
  onChange: playlistsChanged,
  onError: notify,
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

const playlistOf = (view) => (view.startsWith('playlist:') ? playlists.get(view.slice(9)) : undefined);

function viewTracks(view) {
  if (view.startsWith('folder:')) return state.tracks.filter((t) => t.folder === view.slice(7));
  if (view.startsWith('playlist:')) return (playlistOf(view)?.trackIds ?? []).map((id) => state.byId.get(id)).filter(Boolean);
  return state.tracks;
}
const viewIds = (view) => viewTracks(view).map((t) => t.id);
const viewExists = (view) => (view.startsWith('folder:') ? viewTracks(view).length > 0 : view === 'all' || Boolean(playlistOf(view)));

function updateQueue() {
  if (!viewExists(state.queueView)) state.queueView = 'all';
  state.order = reconcile(state.order, viewIds(state.queueView), state.shuffle, state.current?.id);
}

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
  } else if (id !== state.current?.id) { // reloading the same song still leads to the same next one
    dropPreload();
  }
  state.current = track;
  updateQueue();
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
  if (sleep.expired) endSleep(); // ran out while paused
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
  state.queueView = state.view;
  state.order = buildOrder(viewIds(state.queueView), id, state.shuffle);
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

function endSleep() {
  sleep.clear();
  audio.volume = 1;
  showSleep();
}

audio.addEventListener('ended', () => {
  if (sleep.atSongEnd) {
    endSleep();
    const following = upcoming();
    if (following) load(following, { play: false });
    else stop();
    return;
  }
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
  if (sleep.active && wantPlay) {
    if (sleep.expired) {
      stop();
      endSleep();
      return;
    }
    audio.volume = sleep.volume;
    showSleep();
  }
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
  showFavourite();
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

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function showSleep() {
  const label = sleep.atSongEnd ? 'end' : sleep.active ? `${sleep.minutesLeft}m` : '';
  const badge = $('sleep').querySelector('b');
  if (badge.textContent === label) return;
  badge.textContent = label;
  badge.hidden = !label;
  $('sleep').classList.toggle('on', sleep.active);
  $('sleep').setAttribute('aria-label', sleep.atSongEnd ? 'Sleep timer: end of this song'
    : sleep.active ? `Sleep timer: ${sleep.minutesLeft} minutes left` : 'Sleep timer');
}

function showFavourite() {
  $('favourite').setAttribute('aria-pressed', playlists.has(FAVOURITES, state.current?.id));
}

function viewName(view) {
  const playlist = playlistOf(view);
  if (playlist) return playlist.id === FAVOURITES ? '\u2665\uFE0E Favourites' : playlist.name;
  return view === 'all' ? 'All songs' : view.slice('folder:'.length);
}

function showView() {
  if (!viewExists(state.view)) state.view = 'all';
  $('view-name').textContent = viewName(state.view);
}

function emptyMessage(searching) {
  if (searching) return 'No songs match that search.';
  if (state.view === `playlist:${FAVOURITES}`) return 'No favourites yet. Tap the heart while a song is playing.';
  if (playlistOf(state.view)) return 'This playlist is empty. Tap the three dots next to a song to add it.';
  return 'No songs here yet. Add MP3s to your Drive folder, then tap refresh.';
}

/** Matches text containing every typed word, in any order. */
function matcher(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (text) => words.every((word) => text.toLowerCase().includes(word));
}

function showList() {
  const matches = matcher($('search').value);
  const inView = viewTracks(state.view);
  const visible = inView.filter((t) => matches(`${t.title} ${t.artist} ${t.folder}`));
  const favourites = new Set(playlists.get(FAVOURITES)?.trackIds);
  $('list').replaceChildren(...visible.map((track) => {
    const item = element('li', favourites.has(track.id) ? 'fav' : '');
    const button = element('button', track.id === state.current?.id ? 'song current' : 'song');
    button.type = 'button';
    button.dataset.id = track.id;
    const text = element('span', 'text');
    text.append(element('span', 'title', track.title));
    const detail = [track.artist, !state.view.startsWith('folder:') && track.folder].filter(Boolean).join(' · ');
    if (detail) text.append(element('span', 'artist', detail));
    const bars = element('span', 'bars');
    bars.append(element('i'), element('i'), element('i'));
    button.append(text, bars);
    const more = element('button', 'more icon');
    more.type = 'button';
    more.setAttribute('aria-label', `Add ${track.title} to a playlist`);
    more.append(icon('more'));
    item.append(button, more);
    return item;
  }));
  $('count').textContent = `${state.tracks.length} ${state.tracks.length === 1 ? 'song' : 'songs'}`;
  const own = playlistOf(state.view);
  $('playlist-bar').hidden = !own || own.id === FAVOURITES;
  $('playlist-count').textContent = `${inView.length} ${inView.length === 1 ? 'song' : 'songs'}`;
  $('empty').hidden = visible.length > 0;
  $('empty').textContent = emptyMessage($('search').value.trim() !== '');
}

function playlistsChanged() {
  store.set('playlists', playlists.all);
  updateQueue();
  const viewed = state.view;
  showView();
  showFavourite();
  if (viewed.startsWith('playlist:')) return showList();
  // Elsewhere only the hearts can differ, so leave the long list and its scroll position alone.
  const favourites = new Set(playlists.get(FAVOURITES)?.trackIds);
  for (const item of $('list').children) item.classList.toggle('fav', favourites.has(item.firstChild.dataset.id));
}

/* ---------- menus ---------- */

const sheet = $('sheet');
function openSheet(title, ...content) {
  $('sheet-title').textContent = title;
  $('sheet-body').replaceChildren(...content);
  sheet.classList.remove('tall');
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener('click', (event) => { if (event.target === sheet) sheet.close(); });

function option(label, pressed, onClick, detail) {
  const button = element('button', 'option');
  button.type = 'button';
  button.setAttribute('aria-pressed', pressed);
  button.append(element('span', '', label), ...(detail === undefined ? [] : [element('small', '', String(detail))]), icon('check'));
  button.addEventListener('click', () => onClick(button));
  return button;
}

function closeButton(label) {
  const button = element('button', 'plain', label);
  button.type = 'button';
  button.addEventListener('click', () => sheet.close());
  return button;
}

function nameForm(label, value, action, onSubmit) {
  const form = element('form');
  const input = element('input');
  Object.assign(input, { value, placeholder: label, maxLength: 60, required: true, autocomplete: 'off' });
  input.setAttribute('aria-label', label);
  const button = element('button', 'primary', action);
  form.append(input, button);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (name) onSubmit(name);
  });
  return form;
}

function openViewMenu() {
  const choice = (view) => option(viewName(view), view === state.view, () => {
    state.view = view;
    sheet.close();
    showView();
    showList();
    scrollTo(0, 0);
  }, viewTracks(view).length);
  const section = (title, views) => {
    if (!views.length) return [];
    const group = element('section');
    group.append(element('h3', '', title), ...views.map(choice));
    return [group];
  };
  const own = playlists.all.filter(({ id }) => id !== FAVOURITES).map(({ id }) => `playlist:${id}`);
  const folders = [...new Set(state.tracks.map((t) => t.folder))].filter(Boolean).map((folder) => `folder:${folder}`);
  const find = element('input', 'find');
  Object.assign(find, { type: 'search', placeholder: 'Find a folder or playlist', autocomplete: 'off', enterKeyHint: 'search' });
  find.setAttribute('aria-label', 'Find a folder or playlist');
  const none = element('p', 'none', 'No folder or playlist matches that.');
  none.setAttribute('role', 'status');
  none.hidden = true;
  const shown = () => [...$('sheet-body').querySelectorAll('.option:not([hidden])')];
  find.addEventListener('input', () => {
    const matches = matcher(find.value);
    for (const button of $('sheet-body').querySelectorAll('.option')) button.hidden = !matches(button.firstChild.textContent);
    for (const group of $('sheet-body').querySelectorAll('section')) group.hidden = !group.querySelector('.option:not([hidden])');
    none.hidden = shown().length > 0;
    sheet.scrollTop = 0;
  });
  find.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault(); // or the same key press reopens the menu from the button behind it
    const results = shown();
    if (results.length === 1) results[0].click();
    else find.blur(); // puts the phone keyboard away to show more results
  });
  openSheet(
    'Choose what to show',
    find,
    none,
    choice('all'),
    choice(`playlist:${FAVOURITES}`),
    ...section('Playlists', own),
    ...section('Folders', folders),
    closeButton('Close'),
  );
  sheet.classList.add('tall');
  // Long lists open at the current choice. The search box is not focused, so the keyboard stays away until wanted.
  const current = $('sheet-body').querySelector('[aria-pressed="true"]');
  current?.focus({ preventScroll: true });
  current?.scrollIntoView({ block: 'center' });
}

function openSongMenu(track) {
  openSheet(
    track.title,
    ...playlists.all.map(({ id, name }) => option(name, playlists.has(id, track.id), (button) => {
      button.setAttribute('aria-pressed', playlists.toggle(id, track.id));
    })),
    nameForm('New playlist name', '', 'Create', (name) => {
      playlists.toggle(playlists.create(name), track.id);
      openSongMenu(track);
    }),
    closeButton('Done'),
  );
}

function openSleepMenu() {
  const choose = (set) => () => {
    endSleep();
    set?.();
    showSleep();
    sheet.close();
  };
  openSheet(
    sleep.minutesLeft ? `Music stops in ${sleep.minutesLeft} min` : 'Stop the music after',
    ...[15, 30, 60].map((minutes) => option(`${minutes} minutes`, false, choose(() => sleep.setMinutes(minutes)))),
    option('End of this song', sleep.atSongEnd, choose(sleep.setSongEnd)),
    ...(sleep.active ? [option('Turn off timer', false, choose())] : []),
    closeButton('Close'),
  );
}

/* ---------- library and sign-in ---------- */

function setTracks(tracks) {
  state.tracks = tracks;
  state.byId = new Map(tracks.map((t) => [t.id, t]));
  updateQueue();
  if (!state.current && state.byId.has(saved.id)) {
    state.order = buildOrder(viewIds(state.queueView), saved.id, state.shuffle);
    load(saved.id, { play: false, position: saved.position ?? 0 });
  }
  showView();
  showList();
}

function loadFailed(message) {
  notify(t(message));
  if (state.tracks.length) return;
  // Nothing to show yet, so keep the reason on screen.
  showApp();
  $('empty').hidden = false;
  $('empty').textContent = `${t(message)} ${t('Tap refresh to try again.')}`;
}

async function refresh() {
  $('refresh').classList.add('busy');
  try {
    const response = await fetch('/api/tracks');
    if (response.status === 401) return showLogin();
    playlists.load().catch(() => notify('Could not update your playlists. Tap refresh to try again.'));
    const data = await response.json();
    if (data.code === 'setup') return showSetup();
    if (!response.ok) return loadFailed(data.error);
    state.managed = data.managed;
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

const setup = createSetup({
  onDone: () => {
    $('setup').hidden = true;
    showApp();
    refresh();
  },
  onSignedOut: showLogin,
});

function showSetup(options) {
  stop();
  $('app').hidden = true;
  $('login').hidden = true;
  $('setup').hidden = false;
  setup.open(options);
}

function openSettings() {
  const action = (label, onClick) => {
    const button = option(label, false, () => {
      sheet.close();
      onClick();
    });
    button.removeAttribute('aria-pressed');
    return button;
  };
  openSheet(
    'Settings',
    ...(state.managed ? [] : [action('Change music folder', () => showSetup({ canCancel: true }))]),
    action('Sign out', signOut),
    closeButton('Close'),
  );
}

function showApp() {
  $('setup').hidden = true;
  $('login').hidden = true;
  $('app').hidden = false;
}

function showLogin() {
  stop();
  setup.close();
  $('setup').hidden = true;
  $('app').hidden = true;
  $('login').hidden = false;
  $('password').focus();
}

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  say($('login-error'), '');
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: $('password').value }),
    });
    if (!response.ok) {
      say($('login-error'), (await response.json()).error);
      return;
    }
    $('password').value = '';
    showApp();
    refresh();
  } catch {
    say($('login-error'), 'Could not reach the server.');
  }
});

async function signOut() {
  stop();
  const response = await fetch('/api/logout', { method: 'POST' }).catch(() => null);
  if (!response?.ok) return notify('Could not sign out. Check your connection.');
  for (const key of ['player', 'tracks', 'playlists', 'log']) localStorage.removeItem(key); // the language choice stays
  state.current = null;
  location.reload();
}

$('refresh').addEventListener('click', refresh);
$('search').addEventListener('input', showList);
$('list').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { id } = button.closest('li').firstChild.dataset;
  if (button.classList.contains('more')) openSongMenu(state.byId.get(id));
  else if (id === state.current?.id && state.queueView === state.view) togglePlay();
  else playFromList(id);
});
$('favourite').addEventListener('click', () => playlists.toggle(FAVOURITES, state.current.id));
$('now-more').addEventListener('click', () => openSongMenu(state.current));
$('sleep').addEventListener('click', openSleepMenu);
$('view').addEventListener('click', openViewMenu);
$('settings').addEventListener('click', openSettings);
$('rename').addEventListener('click', () => {
  const { id, name } = playlistOf(state.view);
  openSheet('Rename playlist', nameForm('Playlist name', name, 'Save', (next) => {
    playlists.rename(id, next);
    sheet.close();
  }), closeButton('Cancel'));
});
$('delete').addEventListener('click', () => {
  const { id, name } = playlistOf(state.view);
  const confirm = element('button', 'primary wide', 'Delete playlist');
  confirm.type = 'button';
  confirm.addEventListener('click', () => {
    playlists.remove(id);
    sheet.close();
  });
  openSheet(`Delete "${name}"?`, element('p', '', 'The songs stay in your Google Drive.'), confirm, closeButton('Cancel'));
});
$('play').addEventListener('click', togglePlay);
$('next').addEventListener('click', next);
$('prev').addEventListener('click', previous);
$('shuffle').addEventListener('click', () => {
  state.shuffle = !state.shuffle;
  state.order = buildOrder(viewIds(state.queueView), state.current?.id, state.shuffle);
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
  $('elapsed').textContent = clock(Number($('seek').value));
});
$('seek').addEventListener('change', () => {
  scrubbing = false;
  audio.currentTime = Number($('seek').value);
});

startLanguage();
showModes();
showLog();
const cachedTracks = store.get('tracks', null);
if (cachedTracks) {
  // Show the last known library at once; refresh() corrects it.
  showApp();
  setTracks(cachedTracks);
}
refresh();
