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
  assert.deepEqual(reconcile(['c', 'a', 'gone', 'b'], ['a', 'b', 'c', 'new'], true, 'c'), ['c', 'a', 'b', 'new']);
  assert.deepEqual(reconcile(['c', 'a'], ['a', 'b', 'c'], false, 'c'), ['a', 'b', 'c']);
});

test('removing the playing song from its playlist still leads to the song after it', () => {
  const order = reconcile(['a', 'b', 'c'], ['a', 'c'], false, 'b');
  assert.equal(nextId(order, 'b', false), 'c');
  assert.equal(nextId(reconcile(['a', 'b', 'c'], ['b', 'c'], true, 'a'), 'a', false), 'b');
  assert.equal(nextId(reconcile(['a'], [], false, 'a'), 'a', false), null);
});
