// The "Original" setting and what hangs on it.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, installLocalStorage, readData } from './helpers.js';
import * as save from '../src/save.js';
import { createPlayer, EXTRA_STARTING_GOLD } from '../src/sim/player.js';
import { createQuest, endGame, revealTraitor, siegeRunning, warpToChampion } from '../src/sim/quest.js';
import { createWorld, savedPosition } from '../src/sim/world.js';

installLocalStorage();
installDom();
const { spaceSentences } = await import('../src/screens/ui.js');

const { classStats } = readData('charin.json');
const monsters = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsters.names.map((name, i) => ({ name, stats: monsters.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
};

beforeEach(() => { installLocalStorage(); });

test('Original is on unless switched off', () => {
  assert.equal(save.isOriginal(), true);
  save.setOriginal(false);
  assert.equal(save.isOriginal(), false);
  save.setOriginal(true);
  assert.equal(save.isOriginal(), true);
});

test('difficulty counts only with Original off, and is remembered', () => {
  save.saveDifficulty('hard');
  assert.equal(save.damageScale(), 1);
  save.setOriginal(false);
  assert.equal(save.damageScale(), 1.5);
  save.setOriginal(true);
  assert.equal(save.loadDifficulty(), 'hard');
});

test('a new character has the original 50 gold unless given more', () => {
  assert.equal(createPlayer('Ann', classStats[0]).gold, 50);
  assert.equal(createPlayer('Ann', classStats[0], EXTRA_STARTING_GOLD).gold, 100);
});

test('the siege runs from the accusation to the ending', () => {
  const quest = createQuest(null, { traitor: 0 });
  assert.equal(siegeRunning(null), false);
  assert.equal(siegeRunning(quest), false);
  revealTraitor(quest, 1, createPlayer('Ann', classStats[0]), data.items, readData('npcstrings.json'));
  assert.equal(siegeRunning(quest), true);
  endGame(quest, 'victory');
  assert.equal(siegeRunning(quest), false);
});

test('a warp onto a monster stays there, also after loading', () => {
  const world = createWorld(data);
  const pos = warpToChampion(world, 0);
  const [monster] = world.level(pos.level).monsters;
  Object.assign(monster, { x: pos.x, y: pos.y });
  assert.deepEqual(warpToChampion(world, 0), pos);
  const { level, x, y, facing } = pos;
  assert.deepEqual(savedPosition(world, { level, pos: { x, y, facing } }), pos);
});

test('help texts get the missing spaces, and nothing else changes', () => {
  assert.equal(spaceSentences('spell (press 3)Sometimes it is'), 'spell (press 3) Sometimes it is');
  assert.equal(spaceSentences('Visit www.elderscrollstravels.com. The FAQ.'), 'Visit www.elderscrollstravels.com. The FAQ.');
  for (const { body } of readData('help_sections.json')) {
    const spaced = spaceSentences(body);
    assert.doesNotMatch(spaced, /[.!?)][A-Z]/);
    assert.equal(spaced.replaceAll(' ', ''), body.replaceAll(' ', ''));
  }
});
