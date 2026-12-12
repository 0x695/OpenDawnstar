import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installLocalStorage } from './helpers.js';
import * as save from '../src/save.js';

let store;
beforeEach(() => { store = installLocalStorage(); });

test('an unversioned save is upgraded without losing anything', () => {
  save.saveCharacter({ name: 'Ann', gold: 100 });
  save.saveProgress({ dungeonIndex: 3 });
  save.migrateSaves();
  assert.equal(store.get('dawnstar_version'), String(save.SAVE_VERSION));
  assert.equal(save.loadCharacter().name, 'Ann');
  assert.equal(save.loadProgress().dungeonIndex, 3);
});

test('a save from a newer build keeps its version', () => {
  store.set('dawnstar_version', '999');
  save.migrateSaves();
  assert.equal(store.get('dawnstar_version'), '999');
});

test('a damaged entry reads as missing', () => {
  store.set('dawnstar_character', '{"name":');
  assert.equal(save.loadCharacter(), null);
});
