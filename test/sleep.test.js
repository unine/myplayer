import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSleepTimer } from '../public/sleep.js';

test('counts down, fades out at the end, then expires', () => {
  let time = 1_000_000;
  const sleep = createSleepTimer(() => time);
  assert.deepEqual([sleep.active, sleep.volume, sleep.expired], [false, 1, false]);
  sleep.setMinutes(15);
  assert.deepEqual([sleep.minutesLeft, sleep.volume], [15, 1]);
  time += 15 * 60_000 - 5_000;
  assert.deepEqual([sleep.minutesLeft, sleep.volume, sleep.expired], [1, 0.5, false]);
  time += 5_000;
  assert.deepEqual([sleep.volume, sleep.expired], [0, true]);
  sleep.clear();
  assert.deepEqual([sleep.active, sleep.volume], [false, 1]);
});

test('can wait for the end of the song instead', () => {
  const sleep = createSleepTimer();
  sleep.setSongEnd();
  assert.deepEqual([sleep.active, sleep.atSongEnd, sleep.expired, sleep.minutesLeft, sleep.volume], [true, true, false, null, 1]);
});
