import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK_MS, createSim, step } from '../src/sim/step.js';
import { CHEST, WALL, createWorld, worldChanges } from '../src/sim/world.js';
import { readData } from './helpers.js';

const monsterFile = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsterFile.names.map((name, i) => ({ name, stats: monsterFile.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
};
const spells = readData('spellsin.json');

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
    hp: 50, maxHp: 50, magicka: 50, maxMagicka: 50, fatigue: 100, maxFatigue: 100, level: 1, levelXp: 0,
    skillPairs: Array.from({ length: 14 }, () => [5, 40]),
    spellDurations: new Array(25).fill(0),
    knownSpellIds: [11, 21],
  };
  return createSim({
    world, player, pos: { level: 2, x: 10, y: 10, facing: 1 },
    equipped: [null, null, null, null, null, null], endurance: 40, spells, ...extra,
  });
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

test('spell effects run out by the second', () => {
  const sim = makeSim();
  sim.player.spellDurations[5] = 2;
  assert.ok(!types(run(sim, 4)).includes('daedricExpired'));
  assert.ok(types(run(sim, 4)).includes('daedricExpired'));
});

test('walking into or acting on a chest asks for its screen', () => {
  const sim = makeSim();
  const chest = { id: 'c0', x: 10, y: 9, opened: false };
  sim.world.level(2).chests.push(chest);
  sim.world.level(2).tiles[10][9] = CHEST;
  assert.equal(tick(sim, { act: true })[0].chest, chest);
  assert.equal(tick(sim, { move: 'forward' })[0].chest, chest);
  assert.equal(sim.pos.y, 10);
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
  assert.equal(sim.player.hp, 0);
  assert.deepEqual(tick(sim, { move: 'back' }), []);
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
  const sim = makeSim({ inventory: [1, 96] });
  // Not disturbed, and the 10% loss comes up.
  const lucky = (n) => (n === 100 ? 1 : n);
  const { events } = ticksUntil(sim, 'camped', lucky, { camp: true });
  assert.ok(types(events).includes('safeCampingLost'));
  assert.deepEqual(sim.inventory, [1]);
  assert.equal(sim.player.inventory, undefined);
});

test('ambush waves arrive by the second, and too many end the game', () => {
  const sim = makeSim({ ambush: { seconds: 1, correct: false } });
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
});

test('killing the final boss is victory, and the roamer is remembered', () => {
  for (const [type, event] of [[42, 'victory'], [41, null]]) {
    const sim = makeSim();
    const monster = addMonster(sim, 10, 9, 1);
    Object.assign(monster, { type, typeIdx: type });
    const events = tick(sim, { attack: true });
    assert.equal(types(events).includes('victory'), event === 'victory');
    assert.equal(Boolean(sim.player.specialEncounterResolved), type === 41);
  }
});
