// Pure play-order logic, kept apart from the audio element so it can be tested.

export function shuffled(ids, random = Math.random) {
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Play order for a list. When shuffled, the current song comes first so every other song still follows. */
export function buildOrder(ids, currentId, shuffle, random) {
  if (!shuffle) return [...ids];
  const rest = shuffled(ids.filter((id) => id !== currentId), random);
  return ids.includes(currentId) ? [currentId, ...rest] : rest;
}

/**
 * Fits an existing order to a changed list without disturbing a shuffle in progress.
 * If the playing song was removed, it keeps its place so the song after it still comes next.
 */
export function reconcile(order, ids, shuffle, currentId, random) {
  const available = new Set(ids);
  const known = new Set(order);
  const result = shuffle
    ? [...order.filter((id) => available.has(id)), ...shuffled(ids.filter((id) => !known.has(id)), random)]
    : [...ids];
  const place = order.indexOf(currentId);
  if (place >= 0 && !available.has(currentId)) {
    const before = order.slice(0, place).findLast((id) => available.has(id));
    result.splice(result.indexOf(before) + 1, 0, currentId);
  }
  return result;
}

/** The song after currentId, or null when the list is finished. */
export function nextId(order, currentId, wrap) {
  const next = order[order.indexOf(currentId) + 1];
  return next ?? (wrap ? order[0] ?? null : null);
}

export function previousId(order, currentId) {
  const index = order.indexOf(currentId);
  return order[index > 0 ? index - 1 : order.length - 1] ?? null;
}
