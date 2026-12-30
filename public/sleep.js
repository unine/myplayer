// Sleep timer. It is checked from the audio element's own time updates, because
// phones slow down ordinary timers while the screen is locked.

const FADE_MS = 10_000;

export function createSleepTimer(now = Date.now) {
  let deadline = null; // a time, or 'end' for the end of the current song
  return {
    get active() { return deadline !== null; },
    get atSongEnd() { return deadline === 'end'; },
    get minutesLeft() { return typeof deadline === 'number' ? Math.max(1, Math.ceil((deadline - now()) / 60_000)) : null; },
    get expired() { return typeof deadline === 'number' && now() >= deadline; },
    /** 1 normally, falling to 0 over the last seconds. */
    get volume() { return typeof deadline === 'number' ? Math.min(1, Math.max(0, (deadline - now()) / FADE_MS)) : 1; },
    setMinutes(minutes) { deadline = now() + minutes * 60_000; },
    setSongEnd() { deadline = 'end'; },
    clear() { deadline = null; },
  };
}
