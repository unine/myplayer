// Favourites and playlists. Changes show at once, then save in the background, in order.

export const FAVOURITES = 'favourites';

async function api(method, path = '', body) {
  const response = await fetch(`/api/playlists${path}`, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(data?.error ?? 'Not saved. Check your connection and try again.');
  return data;
}

export function createPlaylists({ initial, onChange, onError }) {
  let items = initial;
  let queue = Promise.resolve();
  let changes = 0;

  const set = (next) => {
    items = next;
    onChange();
  };
  const update = (id, change) => items.map((item) => (item.id === id ? { ...item, ...change(item) } : item));

  async function load() {
    await queue;
    const before = changes;
    const { playlists } = await api('GET');
    if (before === changes) set(playlists); // otherwise a newer change is still being saved
  }

  function mutate(next, ...request) {
    const previous = items;
    changes++;
    set(next);
    queue = queue.then(() => api(...request)).catch((error) => {
      changes++;
      set(previous);
      onError(error.message);
      setTimeout(() => load().catch(() => {})); // settle on whatever the server has
    });
  }

  return {
    get all() { return items; },
    get: (id) => items.find((item) => item.id === id),
    has: (id, trackId) => items.find((item) => item.id === id)?.trackIds.includes(trackId) ?? false,
    load,
    toggle(id, trackId) {
      const remove = this.has(id, trackId);
      mutate(
        update(id, ({ trackIds }) => ({ trackIds: remove ? trackIds.filter((t) => t !== trackId) : [...trackIds, trackId] })),
        remove ? 'DELETE' : 'PUT',
        `/${id}/tracks/${trackId}`,
      );
      return !remove;
    },
    create(name) {
      const id = crypto.randomUUID();
      mutate([...items, { id, name, trackIds: [] }], 'POST', '', { id, name });
      return id;
    },
    rename(id, name) { mutate(update(id, () => ({ name })), 'PATCH', `/${id}`, { name }); },
    remove(id) { mutate(items.filter((item) => item.id !== id), 'DELETE', `/${id}`); },
  };
}
