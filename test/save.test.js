import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installLocalStorage } from './helpers.js';
import * as save from '../src/save.js';

let store;
beforeEach(() => { store = installLocalStorage(); });

test('an unversioned save is upgraded without losing anything', () => {
  save.saveCharacter({ name: 'Ann', gold: 100 });
  save.saveProgress({ scene: 'dungeon', dungeonIndex: 3, player: { level: 4 } });
  save.migrateSaves();
  assert.equal(store.get('dawnstar_version'), String(save.SAVE_VERSION));
  assert.equal(save.loadCharacter().name, 'Ann');
  assert.deepEqual(save.loadProgress(), { level: 3, pos: null, mark: null, levels: {}, player: { level: 4 } });
});

test('a save in the removed dungeon 1 goes to camp', () => {
  save.saveProgress({ scene: 'dungeon', dungeonIndex: 1, playerPos: { x: 30, y: 30 }, player: { hp: 7 } });
  save.migrateSaves();
  assert.equal(save.loadProgress().level, 1);
  assert.equal(save.loadProgress().pos, null);
  assert.equal(save.loadProgress().player.hp, 7);
});

test('a camp save keeps its position', () => {
  save.saveProgress({ scene: 'camp', dungeonIndex: 0, playerPos: { x: 9, y: 3, facing: 1 } });
  save.migrateSaves();
  assert.deepEqual(save.loadProgress().pos, { x: 9, y: 3, facing: 1 });
});

test('the manual slot restores character, progress and quest', () => {
  assert.equal(save.restoreSaveSlot(), false);
  save.saveCharacter({ name: 'Ann', gold: 100 });
  save.saveProgress({ level: 5 });
  save.saveQuestState({ traitorIndex: 2 });
  save.writeSaveSlot();
  save.saveCharacter({ name: 'Ann', gold: 0 });
  save.saveProgress({ level: 9 });
  assert.equal(save.restoreSaveSlot(), true);
  assert.equal(save.loadCharacter().gold, 100);
  assert.equal(save.loadProgress().level, 5);
  assert.equal(save.loadQuestState().traitorIndex, 2);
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
