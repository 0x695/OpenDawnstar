import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, SHOP_IDS, createStats, evaluate, record } from '../src/sim/achievements.js';
import { generateLevel } from '../src/sim/levelGen.js';
import { createWorld } from '../src/sim/world.js';
import { readData } from './helpers.js';

const ids = (ctx, unlocked) => evaluate(ctx, unlocked);
const quest = (o = {}) => ({ traitor: 1, accused: null, ended: null, ...o });

test('ids are unique and every entry is described', () => {
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
  for (const a of ACHIEVEMENTS) assert.ok(a.name && a.description && typeof a.check === 'function');
});

test('first kill, death and clearing a dungeon', () => {
  let stats = createStats();
  assert.deepEqual(ids({ stats }), []);
  stats = record(stats, { type: 'monsterDied', cleared: 3 });
  stats = record(stats, { type: 'death', siege: false });
  assert.deepEqual(ids({ stats }).sort(), ['clearDungeon', 'death', 'firstBlood']);
  assert.deepEqual(ids({ stats }, { firstBlood: 1 }).sort(), ['clearDungeon', 'death']);
});

test('record does not change its input and counts a dungeon once', () => {
  const a = createStats();
  const b = record(record(a, { type: 'monsterDied', cleared: 2 }), { type: 'monsterDied', cleared: 2 });
  assert.equal(a.kills, 0);
  assert.equal(b.kills, 2);
  assert.deepEqual(b.cleared, [2]);
});

test('character levels', () => {
  const stats = createStats();
  assert.deepEqual(ids({ stats, player: { level: 5 } }), ['level5']);
  assert.deepEqual(ids({ stats, player: { level: 10 } }).sort(), ['level10', 'level5']);
});

test('every shop must be bought from', () => {
  let stats = createStats();
  for (const shop of SHOP_IDS.slice(0, 3)) stats = record(stats, { type: 'shopBuy', shop });
  assert.ok(!ids({ stats }).includes('shops'));
  stats = record(stats, { type: 'shopBuy', shop: SHOP_IDS[3] });
  assert.ok(ids({ stats }).includes('shops'));
});

test('befriending and accusing', () => {
  const stats = record(createStats(), { type: 'befriend' });
  assert.ok(ids({ stats }).includes('befriend'));
  assert.ok(!ids({ stats, quest: quest({ accused: 2 }) }).includes('rightAccusation'));
  assert.ok(ids({ stats, quest: quest({ accused: 1 }) }).includes('rightAccusation'));
});

test('victory, and victory without dying in the siege', () => {
  const won = quest({ ended: 'victory' });
  assert.deepEqual(ids({ stats: createStats(), quest: won }).sort(), ['flawless', 'victory']);
  const died = record(createStats(), { type: 'death', siege: true });
  const result = ids({ stats: died, quest: won });
  assert.ok(result.includes('victory') && !result.includes('flawless'));
  assert.ok(!ids({ stats: createStats(), quest: quest({ ended: 'overrun' }) }).includes('victory'));
});

test('a custom seed changes the dungeon; no seed is the original one', () => {
  const data = {
    geom: readData('geomin.json'), monsters: readData('monstersin.json'),
    items: readData('itemsin.json'), spells: readData('spellsin.json'), drops: readData('droppeditemsin.json'),
  };
  const same = JSON.stringify(generateLevel(5, data).tiles);
  assert.equal(JSON.stringify(generateLevel(5, data, 5 * 8000).tiles), same);
  assert.notEqual(JSON.stringify(generateLevel(5, data, 12345).tiles), same);
  assert.deepEqual(generateLevel(5, data, 12345).tiles, generateLevel(5, data, 12345).tiles);
  const m = data.monsters;
  const world = createWorld({ ...data, monsters: m.names.map((name, i) => ({ name, stats: m.stats[i] })), seeds: { 5: 12345 } });
  assert.deepEqual(world.level(5).tiles, generateLevel(5, data, 12345).tiles);
  assert.deepEqual(world.level(6).tiles, generateLevel(6, data).tiles);
});
