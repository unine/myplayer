import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOrder, nextId, previousId, reconcile } from '../public/queue.js';

const ids = ['a', 'b', 'c', 'd', 'e'];

test('plays in order, then stops or wraps around', () => {
  const order = buildOrder(ids, 'c', false);
  assert.equal(nextId(order, 'c', false), 'd');
  assert.equal(nextId(order, 'e', false), null);
  assert.equal(nextId(order, 'e', true), 'a');
  assert.equal(previousId(order, 'a'), 'e');
  assert.equal(nextId([], 'a', true), null);
});

test('shuffle starts from the current song and plays every song once', () => {
  const order = buildOrder(ids, 'c', true);
  assert.equal(order[0], 'c');
  assert.deepEqual([...order].sort(), ids);
});

test('a refreshed library keeps the shuffle going', () => {
  assert.deepEqual(reconcile(['c', 'a', 'gone', 'b'], ['a', 'b', 'c', 'new'], true), ['c', 'a', 'b', 'new']);
  assert.deepEqual(reconcile(['c', 'a'], ['a', 'b', 'c'], false), ['a', 'b', 'c']);
});
