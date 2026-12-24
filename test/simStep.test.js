import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK_MS, createSim, step, useInventoryItem, waitDead } from '../src/sim/step.js';
import { createQuest } from '../src/sim/quest.js';
import { createPlayer } from '../src/sim/player.js';
import { BAG, CHEST, PORTAL, WALL, createWorld, flagsAt, worldChanges } from '../src/sim/world.js';
import { readData } from './helpers.js';

const monsterFile = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsterFile.names.map((name, i) => ({ name, stats: monsterFile.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
  spells: readData('spellsin.json'),
};
const { classStats } = readData('charin.json');

// Every percentile roll is 1: both sides succeed.
const roll = () => 1;

// A player in an emptied, fully open level 2, facing north at (10, 10).
function makeSim(extra = {}) {
  const world = createWorld(data);
  const level = world.level(2);
  level.tiles = level.tiles.map((column) => column.map(() => 0));
  level.monsters = [];
  level.chests = [];
  const player = {
    ...createPlayer('Test', classStats[0]),
    hp: 50, maxHp: 50, magicka: 50, maxMagicka: 50, fatigue: 100, maxFatigue: 100,
    skillPairs: Array.from({ length: 14 }, () => [5, 40, 0]),
    knownSpellIds: [11, 21], readiedSpell: null,
  };
  player.attrs[5] = 40;
  return createSim({ world, player, pos: { level: 2, x: 10, y: 10, facing: 1 }, ...extra });
}

function addMonster(sim, x, y, hp) {
  const max = data.monsters[0].stats[14];
  const monster = {
    id: 'm0', name: 'Test', type: 1, typeIdx: 1, x, y, home: { x, y }, hp: hp ?? max, maxHp: max, alive: true,
  };
  sim.world.level(2).monsters.push(monster);
  return monster;
}

const tick = (sim, requests = {}) => step(sim, requests, TICK_MS, roll);
const types = (events) => events.map((e) => e.type);
function run(sim, ticks) {
  const all = [];
  for (let i = 0; i < ticks; i++) all.push(...tick(sim));
  return all;
}

test('steps cost fatigue, turns are free, and idle ticks regain it', () => {
  const sim = makeSim();
  tick(sim, { move: 'forward' });
  assert.deepEqual(sim.pos, { level: 2, x: 10, y: 9, facing: 1 });
  assert.equal(sim.player.fatigue, 99);
  tick(sim, { move: 'turnRight' });
  assert.equal(sim.pos.facing, 2);
  assert.equal(sim.player.fatigue, 99);
  sim.player.fatigue = 10;
  tick(sim);
  assert.equal(sim.player.fatigue, 15);
});

test('strafing keeps the facing; the last point of fatigue leaves you turned', () => {
  const sim = makeSim();
  tick(sim, { move: 'strafeRight' });
  assert.deepEqual(sim.pos, { level: 2, x: 11, y: 10, facing: 1 });
  sim.player.fatigue = 1;
  tick(sim, { move: 'strafeLeft' });
  assert.deepEqual(sim.pos, { level: 2, x: 10, y: 10, facing: 4 });
});

test('no movement at all without fatigue', () => {
  const sim = makeSim();
  sim.player.fatigue = 0;
  tick(sim, { move: 'turnLeft' });
  assert.equal(sim.pos.facing, 1);
});

test('a monster walks up and strikes on its own, scaled by difficulty', () => {
  const normal = makeSim();
  const monster = addMonster(normal, 10, 7);
  const events = run(normal, 20);
  assert.equal(monster.y, 9);
  const blow = events.find((e) => e.type === 'monsterAttack');
  assert.ok(blow.damage > 0);
  assert.equal(normal.popup.lines[0], 'Creature');

  const hard = makeSim({ damageScale: 2 });
  addMonster(hard, 10, 7);
  const harder = run(hard, 20).find((e) => e.type === 'monsterAttack');
  assert.equal(harder.damage, blow.damage * 2);
});

test('attacks have a 500 ms cooldown', () => {
  const sim = makeSim();
  addMonster(sim, 10, 9);
  assert.ok(types(tick(sim, { attack: true })).includes('attack'));
  assert.ok(!types(tick(sim, { attack: true })).includes('attack'));
  assert.ok(types(tick(sim, { act: true })).includes('attack'));
});

test('a kill is reported, stays dead, and frees the tile', () => {
  const sim = makeSim();
  const monster = addMonster(sim, 10, 9, 1);
  assert.ok(types(tick(sim, { attack: true })).includes('monsterDied'));
  assert.equal(monster.alive, false);
  assert.deepEqual(worldChanges(sim.world)[2].dead, ['m0']);
  tick(sim, { move: 'forward' });
  assert.equal(sim.pos.y, 9);
});

test('casting spends magicka, has its own cooldown and needs a target', () => {
  const sim = makeSim();
  tick(sim, { cast: true });
  assert.equal(sim.popup.lines[0], 'No monster');
  assert.equal(sim.player.magicka, 50);

  addMonster(sim, 10, 9);
  run(sim, 2);
  assert.ok(types(tick(sim, { cast: true })).includes('cast'));
  const left = sim.player.magicka;
  assert.ok(left < 50);
  assert.ok(!types(tick(sim, { cast: true })).includes('cast'));
  assert.equal(sim.player.magicka, left);

  sim.player.magicka = 0;
  tick(sim, { cast: true });
  assert.equal(sim.popup.lines[0], 'Not enough');
});

test('the readied spell cycles through the known ones', () => {
  const sim = makeSim();
  tick(sim, { cycle: true });
  assert.equal(sim.player.readiedSpell, 21);
  tick(sim, { cycle: true });
  assert.equal(sim.player.readiedSpell, 11);
});

test('one request per tick; lower ones wait', () => {
  const sim = makeSim();
  tick(sim, { cycle: true, move: 'forward' });
  assert.equal(sim.pos.y, 10);
  tick(sim);
  assert.equal(sim.pos.y, 9);
});

test('spell effects run out by the second, taking the conjured blade', () => {
  const sim = makeSim();
  sim.player.inventory = [{ id: 101, equipped: true, uid: 1, byte: 0 }];
  sim.player.spellDurations[5] = 2;
  assert.ok(!types(run(sim, 4)).includes('expired'));
  assert.ok(types(run(sim, 4)).includes('expired'));
  assert.deepEqual(sim.player.inventory, []);
});

function addChest(sim, x, y) {
  const chest = { id: 'c0', x, y, itemIndex: 0, spellId: 0, opened: false };
  sim.world.level(2).chests.push(chest);
  sim.world.level(2).tiles[x][y] = CHEST;
  return chest;
}

test('acting on a chest empties it into the pack, without gold', () => {
  const sim = makeSim();
  const chest = addChest(sim, 10, 9);
  const { gold } = sim.player;
  assert.ok(types(tick(sim, { act: true })).includes('chestOpened'));
  assert.equal(chest.opened, true);
  assert.deepEqual(sim.player.inventory.map((e) => e.id), [1]);
  assert.equal(sim.player.gold, gold);
  assert.equal(sim.popup.lines[0], 'Hatchet');
  assert.equal(sim.pos.y, 10);
});

test('a step that faces a chest names it, and stepping on it leaves it shut', () => {
  const sim = makeSim();
  const chest = addChest(sim, 10, 8);
  tick(sim, { move: 'forward' });
  assert.equal(sim.popup.lines[0], 'Chest');
  assert.ok(!types(tick(sim, { move: 'forward' })).includes('chestOpened'));
  assert.equal(sim.pos.y, 8);
  assert.equal(chest.opened, false);
});

test('walking into a person neither moves nor talks', () => {
  const sim = makeSim();
  sim.world.level(2).npcs.push({ id: 'n', name: 'N', x: 10, y: 9, type: 'peddler' });
  assert.ok(!types(tick(sim, { move: 'forward' })).includes('interact'));
  assert.equal(sim.pos.y, 10);
});

test('a bag on the warp square is collected before the warp', () => {
  const sim = makeSim();
  sim.world.level(2).tiles[10][9] = PORTAL;
  sim.world.level(2).bags = [{ x: 10, y: 9, fromPlayer: true, items: [{ id: 52, byte: 0, uid: 0 }] }];
  assert.ok(types(tick(sim, { move: 'forward' })).includes('pickedUp'));
  assert.equal(sim.pos.level, 1);
  assert.deepEqual(sim.player.inventory.map((e) => e.id), [52]);
});

test('a full pack turns the chest into a bag, which is saved', () => {
  const sim = makeSim();
  sim.player.inventory = Array.from({ length: 24 }, (_, i) => ({ id: 1, equipped: false, uid: i + 1, byte: 0 }));
  sim.world.level(2).chests.push({ id: 'c0', x: 10, y: 9, itemIndex: 85, spellId: 11, opened: false });
  tick(sim, { act: true });
  const again = createWorld(data, worldChanges(sim.world));
  assert.deepEqual(again.level(2).bags[0].items.map((e) => [e.id, e.byte]), [[86, 11]]);
  assert.ok(flagsAt(again, 2, 10, 9) & BAG);
});

test('stepping onto a bag picks it up', () => {
  const sim = makeSim();
  sim.world.level(2).bags = [{ x: 10, y: 9, fromPlayer: false, items: [{ id: 52, byte: 0, uid: 0 }] }];
  assert.ok(types(tick(sim, { move: 'forward' })).includes('pickedUp'));
  assert.deepEqual(sim.player.inventory.map((e) => e.id), [52]);
  assert.equal(sim.player.giftPoints, 1);
  assert.deepEqual(sim.world.level(2).bags, []);
});

test('a slain monster may drop a bag where it stood', () => {
  const sim = makeSim();
  addMonster(sim, 10, 9, 1);
  tick(sim, { attack: true });
  assert.equal(sim.world.level(2).bags.length, 1);
  assert.ok(worldChanges(sim.world)[2].bags.length);
});

test('walls block', () => {
  const sim = makeSim();
  sim.world.level(2).tiles[10][9] = WALL;
  tick(sim, { move: 'forward' });
  assert.equal(sim.pos.y, 10);
});

test('death ends the ticking', () => {
  const sim = makeSim();
  addMonster(sim, 10, 9);
  sim.player.hp = 1;
  const events = run(sim, 8);
  assert.equal(events.at(-1).type, 'death');
  assert.deepEqual(tick(sim, { move: 'back' }), []);
});

test('death strips the pack but for worn things and gifts, and heals at the return point', () => {
  const sim = makeSim();
  Object.assign(sim.player, {
    inventory: [
      { id: 1, equipped: true, uid: 1, byte: 0 }, { id: 2, equipped: false, uid: 2, byte: 0 },
      { id: 52, equipped: false, uid: 3, byte: 0 }, { id: 101, equipped: true, uid: 4, byte: 0 },
    ],
    ailments: 0xF8, starFrost: true, increaseHarm: true, hp: 1,
    warpMark: { level: 2, x: 3, y: 3, facing: 1 },
  });
  sim.player.spellDurations[0] = 20;
  const events = run(sim, 8); // Troll Thirst drains the last point
  const death = events.find((e) => e.type === 'death');
  assert.equal(death.lost, 1);
  assert.deepEqual(sim.player.inventory.map((e) => e.id), [1, 52]);
  assert.deepEqual([sim.player.hp, sim.player.ailments, sim.player.starFrost, sim.player.increaseHarm],
    [50, 0, false, false]);
  assert.equal(sim.player.spellDurations[0], 0);
  assert.deepEqual(sim.pos, { level: 1, x: 13, y: 6, facing: 4 });
  assert.equal(sim.player.warpMark.x, 3);
});

test('ailments tick while camping', () => {
  const sim = makeSim();
  sim.player.ailments = 1 << 3; // Troll Thirst
  step(sim, { camp: true }, TICK_MS, (n) => n);
  for (let i = 0; i < 4; i++) step(sim, {}, TICK_MS, (n) => n);
  assert.equal(sim.player.hp, 49);
});

test('Snow Mirage brings three monsters', () => {
  const sim = makeSim();
  const monster = addMonster(sim, 10, 9);
  const stats = [...data.monsters[0].stats];
  stats[11] = 2;
  sim.world.data = { ...data, monsters: [{ name: 'Test', stats }, ...data.monsters.slice(1)] };
  sim.player.hp = sim.player.maxHp = 1000;
  // The monster hits, the player fails to dodge, and the infliction comes up.
  let n = 0;
  const roll = (max) => (max === 100 ? [1, 100, 1][n++ % 3] : 1);
  let spawned;
  for (let i = 0; i < 8 && !spawned; i++) spawned = step(sim, {}, TICK_MS, roll).find((e) => e.type === 'spawned');
  assert.equal(spawned.monsters.length, 3);
  assert.ok(sim.player.ailments & 2);
  assert.ok(monster.alive);
});

test('a level-up is reported until it is dealt with', () => {
  const sim = makeSim();
  addMonster(sim, 10, 9);
  sim.player.levelXp = 9;
  sim.player.skillPairs = Array.from({ length: 14 }, () => [5, 95, 10]);
  sim.player.inventory = [{ id: 1, equipped: true, uid: 1, byte: 0 }];
  // Both rolls succeed with the second higher: a solid hit, worth experience.
  let n = 0;
  const events = step(sim, { attack: true }, TICK_MS, () => (n++ % 2 ? 2 : 1));
  assert.equal(events.at(-1).type, 'levelUp');
  assert.equal(sim.player.level, 2);
  assert.equal(tick(sim).at(-1).type, 'levelUp');
});

test('every spell can be cast, and only the pack changes for those without effect', () => {
  for (let id = 1; id <= 25; id++) {
    const sim = makeSim();
    addMonster(sim, 10, 9);
    Object.assign(sim.player, { knownSpellIds: [id], magicka: 200, maxMagicka: 200 });
    const events = tick(sim, { cast: true });
    assert.ok(types(events).includes('cast'), `spell ${id}`);
    assert.ok(sim.player.magicka < 200 || id === 8, `spell ${id}`);
    assert.ok(Number.isFinite(sim.player.hp));
  }
});

test('a monster keeps a spell mark across a reload', () => {
  const world = createWorld(data);
  const [first] = world.level(2).monsters;
  first.marks = { harmArmor: 12 };
  const again = createWorld(data, worldChanges(world)).level(2).monsters[0];
  assert.deepEqual(again.marks, { harmArmor: 12 });
});

test('a Warp Rune marks the spot and returns to it', () => {
  const sim = makeSim();
  sim.player.inventory = [{ id: 87, equipped: false, uid: 1, byte: 0 }, { id: 87, equipped: false, uid: 2, byte: 0 }];
  useInventoryItem(sim, 0, roll);
  assert.equal(sim.pos.level, 1);
  useInventoryItem(sim, 0, roll);
  assert.deepEqual(sim.pos, { level: 2, x: 10, y: 10, facing: 1 });
});

test('a killing rune slays the monster ahead', () => {
  const sim = makeSim();
  const monster = addMonster(sim, 10, 9);
  sim.player.inventory = [{ id: 99, equipped: false, uid: 1, byte: 0 }];
  const result = useInventoryItem(sim, 0, roll);
  assert.ok(types(result.events).includes('monsterDied'));
  assert.equal(monster.alive, false);
});

test('where monsters walked and how hurt they are survives a reload', () => {
  const world = createWorld(data);
  const [first] = world.level(2).monsters;
  first.x += 1;
  first.hp -= 1;
  const again = createWorld(data, worldChanges(world)).level(2).monsters[0];
  assert.deepEqual([again.x, again.y, again.hp], [first.x, first.y, first.hp]);
});

// Every roll is the highest: no disturbance, nothing lost or cured.
const high = (n) => n;
function ticksUntil(sim, type, rolls, requests = {}) {
  let next = requests;
  for (let i = 1; i <= 40; i++) {
    const events = step(sim, next, TICK_MS, rolls);
    next = {};
    const found = events.find((e) => e.type === type);
    if (found) return { ticks: i, found, events };
  }
  return assert.fail(`no ${type}`);
}

test('camping holds the game, rests, and delays a queued move by one tick', () => {
  const sim = makeSim();
  Object.assign(sim.player, { hp: 5, magicka: 0, fatigue: 10 });
  step(sim, { camp: true }, TICK_MS, high);
  assert.equal(sim.camp.mode, 'resting');
  step(sim, { move: 'forward' }, TICK_MS, high);
  assert.equal(sim.pos.y, 10);
  const { found } = ticksUntil(sim, 'camped', high);
  assert.equal(found.outcome, 'complete');
  assert.equal(sim.popup.lines[1], 'complete!');
  assert.deepEqual([sim.player.hp, sim.player.magicka], [50, 50]);
  assert.equal(sim.pos.y, 10);
  step(sim, {}, TICK_MS, high);
  assert.equal(sim.pos.y, 9);
});

test('a disturbed rest leaves a monster beside the player that fights and is saved', () => {
  const sim = makeSim();
  sim.player.hp = 20;
  const { found } = ticksUntil(sim, 'camped', roll, { camp: true });
  assert.equal(found.outcome, 'disturbed');
  const [monster] = found.monsters;
  assert.equal(Math.abs(monster.x - 10) + Math.abs(monster.y - 10), 1);
  assert.ok(ticksUntil(sim, 'monsterAttack', roll).found);
  const reloaded = createWorld(data, worldChanges(sim.world)).level(2).monsters;
  assert.ok(reloaded.some((m) => m.id === monster.id && m.x === monster.x && m.alive));
});

test('camping is refused with a monster in view', () => {
  const sim = makeSim();
  addMonster(sim, 10, 8);
  step(sim, { camp: true }, TICK_MS, high);
  assert.equal(sim.camp.mode, null);
  assert.equal(sim.popup.lines[0], 'Cannot');
});

test('the camp key does nothing with a chest ahead', () => {
  const sim = makeSim();
  sim.world.level(2).chests.push({ id: 'c0', x: 10, y: 9, opened: false });
  step(sim, { camp: true }, TICK_MS, high);
  assert.equal(sim.camp.mode, null);
});

test('resting can use up a Camp Ward', () => {
  const sim = makeSim();
  sim.player.inventory = [{ id: 1 }, { id: 96 }];
  sim.player.safeCamp = true;
  const lucky = (n) => (n === 100 ? 1 : n);
  const { events } = ticksUntil(sim, 'camped', lucky, { camp: true });
  assert.ok(types(events).includes('safeCampingLost'));
  assert.deepEqual(sim.player.inventory, [{ id: 1 }]);
  assert.equal(sim.player.safeCamp, false);
});

test('ambush waves arrive by the second, and too many end the game', () => {
  const sim = makeSim();
  sim.quest.ambush = { seconds: 1, correct: false };
  sim.pos = { level: 1, x: 9, y: 9, facing: 1 };
  Object.assign(sim.player, { hp: 100000, maxHp: 100000 });
  // Monsters appear in the middle of the camp, spread along its north road.
  let wave = 0;
  const centre = (n) => (n === 17 ? 8 - (wave++ >> 1) % 7 : 1);
  const first = ticksUntil(sim, 'ambush', centre);
  assert.equal(first.ticks, 16); // second 5 of a count that starts at 1
  assert.ok(sim.world.level(1).monsters.length === 1);
  let events = [];
  for (let i = 0; i < 600 && !sim.dead; i++) {
    sim.player.hp = sim.player.maxHp; // stay alive while they gather
    events = step(sim, {}, TICK_MS, centre);
  }
  assert.ok(types(events).includes('overrun'));
  assert.equal(sim.quest.ended, 'overrun');
  assert.deepEqual(tick(sim, { move: 'back' }), []);
});

test('waves arrive on the level the player is on, also on the death screen', () => {
  const quest = createQuest(null, { traitor: 0 });
  quest.ambush = { seconds: 1, correct: true };
  const sim = makeSim({ quest });
  sim.dead = true;
  const events = [];
  for (let i = 0; i < 8; i++) events.push(...waitDead(sim, TICK_MS, roll));
  assert.equal(quest.ambush.seconds, 3);
  assert.deepEqual(types(events), ['ambush']);
  assert.equal(sim.world.level(2).monsters.length, 1);
  assert.equal(sim.world.level(1).monsters.length, 0);
});

test('a step that changes tile drops the death greeting; a turn does not', () => {
  const sim = makeSim();
  sim.quest.deathGreeting = true;
  tick(sim, { move: 'turnLeft' });
  assert.equal(sim.quest.deathGreeting, true);
  tick(sim, { move: 'strafeRight' });
  assert.equal(sim.quest.deathGreeting, false);
});

test('killing the final boss is victory, and the roamer is remembered', () => {
  for (const [type, event] of [[42, 'victory'], [41, null]]) {
    const sim = makeSim();
    const monster = addMonster(sim, 10, 9, 1);
    Object.assign(monster, { type, typeIdx: type });
    const events = tick(sim, { attack: true });
    assert.equal(types(events).includes('victory'), event === 'victory');
    assert.equal(sim.quest.ended, event);
    assert.equal(sim.player.specialEncounterResolved, type === 41);
  }
});

test('a warp to camp takes a roaming Gehenoth off the level', () => {
  const sim = makeSim();
  const roamer = addMonster(sim, 12, 12);
  roamer.type = roamer.typeIdx = 41;
  sim.world.level(2).tiles[10][9] = PORTAL;
  tick(sim, { move: 'forward' });
  assert.equal(sim.pos.level, 1);
  assert.equal(sim.world.level(2).monsters.some((m) => m.type === 41 && m.alive), false);
});

test('a person ahead is named once, after a move', () => {
  const sim = makeSim();
  sim.world.level(2).npcs.push({ id: 'n', name: 'Nils', x: 10, y: 8, type: 'peddler' });
  tick(sim, { move: 'forward' });
  assert.equal(sim.popup.lines[0], 'Nils');
  run(sim, 40);
  assert.equal(sim.popup.lines, null);
});

