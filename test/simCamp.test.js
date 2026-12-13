import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCamp, requestCamp, tickCamp, rest, spawnMonsterNear, createAmbush, tickAmbushSecond,
  AMBUSH_CORRECT, AMBUSH_WRONG,
} from '../src/sim/camp.js';
import { createWorld, flagsAt, worldChanges, WALL, MONSTER, PORTAL, NPC } from '../src/sim/world.js';
import { MESSAGES } from '../src/sim/messages.js';
import { readData } from './helpers.js';

const monsters = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsters.names.map((name, i) => ({ name, stats: monsters.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
};

// Returns the given results in turn and fails on any other roll.
function script(...values) {
  const roll = (n) => {
    assert.ok(values.length, `unexpected R(${n})`);
    return values.shift();
  };
  roll.left = () => values.length;
  return roll;
}

const makePlayer = (extra = {}) => ({
  level: 1, hp: 10, maxHp: 40, magicka: 0, maxMagicka: 30, fatigue: 5, maxFatigue: 65,
  ailments: 0, safeCamp: false, increaseHarm: true, increaseArmor: true,
  specialEncounterResolved: false,
  inventory: [{ id: 1 }, { id: 27, equipped: true }, { id: 96 }], ...extra,
});
const noCure = [100, 100, 100, 100, 100, 100];

function setup(levelId = 2, extra = {}) {
  const world = createWorld(data);
  const level = world.level(levelId);
  level.monsters.length = 0;
  return { world, level, pos: { level: levelId, x: 17, y: 2 }, player: makePlayer(extra) };
}

function ticks(camp, context, roll) {
  for (let i = 1; i <= 40; i++) {
    const result = tickCamp(camp, 250, context, roll);
    if (!result.camping) return { ms: i * 250, ...result };
  }
  return assert.fail('camp never ended');
}

test('a monster in view refuses camping', () => {
  const camp = createCamp();
  const result = requestCamp(camp, { ...setup(), monsterInView: true }, script());
  assert.equal(result.started, false);
  assert.equal(result.message, MESSAGES.cannotCamp);
  assert.equal(camp.mode, null);
});

test('an undisturbed camp rests fully after more than 5000 ms', () => {
  const context = setup();
  const camp = createCamp();
  requestCamp(camp, context, script());
  const result = ticks(camp, context, script(2, 100, ...noCure));
  assert.equal(result.ms, 5250);
  assert.equal(result.outcome, 'complete');
  assert.equal(result.message, MESSAGES.restComplete);
  const { hp, magicka, fatigue, increaseHarm, increaseArmor } = context.player;
  assert.deepEqual([hp, magicka, fatigue, increaseHarm, increaseArmor], [40, 30, 65, false, false]);
});

test('a disturbance gives two thirds and a monster of the level tier', () => {
  const context = setup();
  const camp = createCamp();
  requestCamp(camp, context, script());
  const roll = script(1, 100, ...noCure, 1);
  const result = ticks(camp, context, roll);
  assert.equal(roll.left(), 0);
  assert.equal(result.ms, 2750);
  assert.equal(result.outcome, 'disturbed');
  assert.equal(context.player.hp, 30);
  assert.equal(context.player.fatigue, 45);
  const [monster] = result.monsters;
  assert.equal(monster.type, 1);
  assert.equal(Math.abs(monster.x - 17) + Math.abs(monster.y - 2), 1);
  assert.equal(context.level.monsters.at(-1), monster);
});

test('the roamer needs character level 4 and overrides Safe Camping', () => {
  const context = setup(2, { level: 4, safeCamp: true });
  const camp = createCamp();
  requestCamp(camp, context, script(1));
  assert.equal(camp.mode, 'roamer');
  const result = ticks(camp, context, script(100, ...noCure));
  assert.equal(result.outcome, 'disturbed');
  assert.equal(result.monsters[0].type, 41);
});

test('Safe Camping and the camp level are never disturbed', () => {
  const safe = createCamp();
  requestCamp(safe, setup(2, { safeCamp: true }), script());
  assert.equal(safe.mode, 'safe');

  const context = setup(1, { level: 9 });
  const camp = createCamp();
  requestCamp(camp, context, script(1));
  assert.equal(camp.mode, 'safe');
  assert.equal(ticks(camp, context, script(100, ...noCure)).outcome, 'complete');
});

test('rest may use up the Safe Camping item and cure ailments', () => {
  const player = makePlayer({ ailments: 0xFF });
  const result = rest(player, false, script(10, 25, 26, 1, 100, 100, 1));
  assert.equal(result.lostSafeCamping, true);
  assert.deepEqual(player.inventory.map((e) => e.id), [1, 27]);
  assert.deepEqual(result.cured, [1, 3, 8]);
  assert.equal(player.ailments, 0xFF & ~0b10000101);
  // Winter Worn was active: three quarters of the missing 30, 30 and 60.
  assert.deepEqual([player.hp, player.magicka, player.fatigue], [32, 22, 50]);
});

test('spawning picks a free tile and rolls nothing when there is none', () => {
  const { world, level, pos } = setup();
  const monster = spawnMonsterNear(world, pos, 16, script(10));
  assert.equal(monster.type, 17, 'a number overrides the tier, not the type');
  assert.equal(flagsAt(world, 2, monster.x, monster.y) & (WALL | PORTAL | NPC), 0);
  assert.ok(flagsAt(world, 2, monster.x, monster.y) & MONSTER);
  assert.doesNotThrow(() => worldChanges(world));
  level.tiles = level.tiles.map((column) => column.map(() => WALL));
  assert.equal(spawnMonsterNear(world, pos, null, script()), null);
});

test('ambush waves follow the schedule and end with the boss', () => {
  for (const [correct, schedule] of [[true, AMBUSH_CORRECT], [false, AMBUSH_WRONG]]) {
    const world = createWorld(data);
    const context = { world, pos: { level: 1 } };
    const ambush = createAmbush(correct);
    const waves = [];
    for (let second = 2; second <= 150; second++) {
      const result = tickAmbushSecond(ambush, context, (n) => (n === 17 ? 8 : 1));
      if (result.monsters.length) waves.push([second, result.monsters[0].type]);
      for (const m of result.monsters) {
        assert.equal(result.message, MESSAGES.enemyArrived);
        m.hp = 0;
        m.alive = false;
      }
    }
    assert.deepEqual(waves.map(([at]) => at), [...schedule.map(([at]) => at), 140]);
    assert.equal(waves.at(-1)[1], 42);
  }
});

test('a sixth living monster ends the game', () => {
  const context = { world: createWorld(data), pos: { level: 1 } };
  const ambush = createAmbush(false);
  let seed = 0;
  const roll = (n) => 1 + (seed++ * 7) % n;
  const over = [];
  for (let second = 2; second <= 60; second++) {
    const result = tickAmbushSecond(ambush, context, roll);
    if (result.monsters.length) over.push(result.gameOver);
  }
  assert.deepEqual(over, [false, false, false, false, false, true]);
});
