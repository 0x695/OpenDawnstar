import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installLocalStorage, readData } from './helpers.js';
import * as save from '../src/save.js';
import { createPlayer } from '../src/sim/player.js';

const { classStats } = readData('charin.json');
const migrate = () => save.migrateSaves({ classStats });

let store;
beforeEach(() => { store = installLocalStorage(); });

test('an unversioned save is upgraded without losing anything', () => {
  save.saveCharacter({ name: 'Ann', gold: 100 });
  save.saveProgress({ scene: 'dungeon', dungeonIndex: 3, player: { level: 4 } });
  migrate();
  assert.equal(store.get('dawnstar_version'), String(save.SAVE_VERSION));
  assert.equal(save.loadCharacter().name, 'Ann');
  assert.deepEqual(save.loadProgress(), { level: 3, pos: null, levels: {} });
  assert.equal(save.loadCharacter().level, 4);
  assert.equal(save.loadCharacter().gold, 100);
});

test('a save in the removed dungeon 1 goes to camp', () => {
  save.saveProgress({ scene: 'dungeon', dungeonIndex: 1, playerPos: { x: 30, y: 30 }, player: { hp: 7 } });
  migrate();
  assert.equal(save.loadProgress().level, 1);
  assert.equal(save.loadProgress().pos, null);
});

test('a camp save keeps its position', () => {
  save.saveProgress({ scene: 'camp', dungeonIndex: 0, playerPos: { x: 9, y: 3, facing: 1 } });
  migrate();
  assert.deepEqual(save.loadProgress().pos, { x: 9, y: 3, facing: 1 });
});

// A version 2 save: a Battlemage with worn starting gear, loot and progress.
function writeVersion2() {
  store.set('dawnstar_version', '2');
  save.saveCharacter({
    name: 'Bea', className: 'Battlemage', classIndex: 1, gold: 321,
    inventory: [
      { index: 6, name: 'Club' }, { index: 26, name: 'Padded Cloth' }, { index: 51, name: 'Winter Shawl' },
      { index: 88, name: 'Healing Balm' }, { index: 100, name: 'Daedric Weapon' },
    ],
    equipped: [6, 26, null, null, null, null, null],
  });
  const skillPairs = classStats[1].slice(13).reduce((out, v, i, all) => (i % 2 ? out : [...out, [v, all[i + 1]]]), []);
  skillPairs[4] = [6, skillPairs[4][1], 3];
  save.saveProgress({
    level: 4, pos: { x: 2, y: 3, facing: 2 }, mark: { level: 4, x: 1, y: 1, facing: 1 }, ambush: null,
    levels: { 4: { dead: ['m1'], opened: [] } },
    player: {
      hp: 12, maxHp: 39, magicka: 5, maxMagicka: 77, fatigue: 50, maxFatigue: 150, level: 3, levelXp: 4,
      skillPairs, spellDurations: new Array(25).fill(0), readiedSpell: 21, starFrost: false,
      specialEncounterResolved: true,
    },
  });
}

test('a version 2 save becomes one player record', () => {
  writeVersion2();
  migrate();
  const c = save.loadCharacter();
  assert.deepEqual([c.name, c.classIndex, c.raceIndex, c.gold, c.level, c.levelXp], ['Bea', 1, 2, 321, 3, 4]);
  assert.deepEqual(c.skillPairs[4].slice(0, 1).concat(c.skillPairs[4][2]), [6, 3]);
  assert.deepEqual([c.hp, c.magicka, c.fatigue], [12, 5, 50]);
  assert.equal(c.attrMarks[2], true); // Destruction rose, so Willpower is offered
  assert.deepEqual(c.knownSpellIds, [11, 21]);
  assert.equal(c.readiedSpell, 21);
  assert.deepEqual(c.inventory.map((e) => [e.id, e.equipped]),
    [[7, true], [27, true], [52, false], [89, false]]);
  assert.equal(new Set(c.inventory.map((e) => e.uid)).size, 4);
  assert.equal(c.giftPoints, 1);
  assert.deepEqual(c.warpMark, { level: 4, x: 1, y: 1, facing: 1 });
  assert.equal(c.specialEncounterResolved, true);
  assert.deepEqual(save.loadProgress(), {
    level: 4, pos: { x: 2, y: 3, facing: 2 }, levels: { 4: { dead: ['m1'], opened: [] } },
  });
});

test('gear still worn after a death is kept, and 24 slots are the limit', () => {
  store.set('dawnstar_version', '2');
  save.saveCharacter({
    name: 'Cy', classIndex: 0, gold: 0,
    inventory: Array.from({ length: 30 }, () => ({ index: 0 })), equipped: [null, 26, null],
  });
  migrate();
  const { inventory } = save.loadCharacter();
  assert.equal(inventory.length, 24);
  assert.deepEqual([inventory[0].id, inventory[0].equipped], [27, true]);
});

test('the manual save from version 2 is upgraded too', () => {
  writeVersion2();
  store.set('dawnstar_slot', JSON.stringify({
    character: save.loadCharacter(), progress: save.loadProgress(), quest: { traitorIndex: 1 },
  }));
  migrate();
  assert.equal(save.restoreSaveSlot(), true);
  assert.equal(save.loadCharacter().inventory.length, 4);
  assert.equal(save.loadCharacter().level, 3);
  assert.equal(save.loadProgress().player, undefined);
  assert.equal(save.loadQuestState().traitor, 1);
});

test('a version 3 quest keeps its traitor, and a running siege moves into it', () => {
  store.set('dawnstar_version', '3');
  save.saveCharacter({ name: 'Ann', skillPairs: [] });
  save.saveProgress({ level: 1, pos: null, ambush: { seconds: 30, correct: false }, levels: {} });
  save.saveQuestState({ traitorIndex: 2, accused: 0, cluesCollected: [] });
  store.set('dawnstar_slot', JSON.stringify({
    character: save.loadCharacter(), progress: { level: 3, ambush: null }, quest: { traitorIndex: 3 },
  }));
  migrate();
  const quest = save.loadQuestState();
  assert.deepEqual([quest.traitor, quest.accused, quest.flags.length], [2, 0, 96]);
  assert.deepEqual(quest.ambush, { seconds: 30, correct: false });
  assert.deepEqual(save.loadProgress(), { level: 1, pos: null, levels: {} });
  const slot = save.loadSaveSlot();
  assert.deepEqual([slot.quest.traitor, slot.quest.accused, slot.quest.ambush], [3, null, null]);
  assert.deepEqual(slot.progress, { level: 3 });
});

test('a player record round-trips and migrating again changes nothing', () => {
  writeVersion2();
  migrate();
  const before = [...store];
  migrate();
  assert.deepEqual([...store], before);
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
  migrate();
  assert.equal(store.get('dawnstar_version'), '999');
});

test('a damaged entry reads as missing', () => {
  store.set('dawnstar_character', '{"name":');
  assert.equal(save.loadCharacter(), null);
});

test('a damaged player record does not count as a saved game', () => {
  const good = createPlayer('Ann', classStats[0]);
  save.saveCharacter(good);
  assert.equal(save.hasSavedGame(), true);
  for (const bad of [
    {}, { name: 'X' }, { ...good, inventory: null }, { ...good, inventory: [null] },
    { ...good, skillPairs: undefined }, { ...good, hp: 'abc' }, { ...good, maxHp: null },
  ]) {
    save.saveCharacter(bad);
    assert.equal(save.hasSavedGame(), false, JSON.stringify(bad).slice(0, 80));
  }
});

