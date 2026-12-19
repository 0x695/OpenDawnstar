import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, installLocalStorage } from './helpers.js';

installLocalStorage();
installDom();
const { parseSeed } = await import('../src/screens/seed.js');
const { resetRun } = await import('../src/play.js');
const { session } = await import('../src/session.js');

test('parseSeed takes digits only, up to nine', () => {
  assert.equal(parseSeed('0'), 0);
  assert.equal(parseSeed('123456789'), 123456789);
  for (const bad of ['', '-1', '1.5', 'abc', '1234567890']) assert.equal(parseSeed(bad), null);
});

test('resetRun forgets a custom dungeon', () => {
  session.sandbox = { level: 2, seed: 1 };
  resetRun();
  assert.equal(session.sandbox, null);
});
