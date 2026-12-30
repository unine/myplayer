import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { thai, toKey } from '../public/i18n.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

test('everything shown during sign-in and setup has a Thai version', () => {
  const html = read('public/index.html');
  const page = [...html.matchAll(/<(\w+)[^>]* data-t>(.*?)<\/\1>/gs)].map((match) => toKey(match[2]));
  assert.equal(page.length, html.match(/ data-t>/g).length);
  const messages = [
    ...all(read('public/setup.js'), /'((?:[A-Z][^'\n]*[ .…][^'\n]*)|Copy|Copied)'/g),
    ...all(read('public/app.js'), /(?:say\(\$\('login-error'\), |loadFailed\(|(?<![\w.])t\()'([^']+)'/g),
    ...all(read('src/setup.js'), /DriveError\('([^']+)'/g),
    ...all(read('src/drive.js'), /(?:DriveError\(|NOT_A_KEY = )'([^']+)'/g),
    ...all(read('src/index.js'), /error: '([^']+)'/g),
  ];
  assert.ok(page.length > 30 && messages.length > 20, 'the search patterns still find text');
  const unseen = ['That file is not audio.', 'Please sign in.', 'Setup is not finished.', 'Not found.']; // handled without showing them
  const missing = [...page, ...messages].filter((text) => !thai[text] && !unseen.includes(text));
  assert.deepEqual(missing, []);
});

test('Thai text keeps the bold parts and the blanks of the English', () => {
  for (const [english, translated] of Object.entries(thai)) {
    assert.match(translated, /[\u0E00-\u0E7F]/, english);
    assert.equal(translated.split('**').length % 2, 1, english);
    assert.deepEqual(translated.match(/\{\w+\}/g), english.match(/\{\w+\}/g), english);
  }
});
