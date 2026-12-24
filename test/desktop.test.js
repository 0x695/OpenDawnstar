import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBrowserShortcut } from '../src/desktop.js';

test('the app blocks reload and print, but no game key', () => {
  const press = (key, ctrlKey = false) => isBrowserShortcut({ key, ctrlKey, metaKey: false });
  assert.ok(press('F5') && press('r', true) && press('R', true) && press('p', true));
  for (const key of ['r', 'f', 'p', 'F11', '7', 'Escape']) assert.ok(!press(key), key);
});
