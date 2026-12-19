import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tickMonsters } from '../src/sim/monsterAI.js';

const row = [1, 1, 3, 95, 5, 30, 30, 25, 5, 0, 0, 0, 0, 0, 80, 0, 0];
const roll = (n) => (n === 2 ? 1 : 50);

function makeState(monster, levelExtra = {}) {
  return {
    now: 0,
    player: {
      x: 10, y: 10, hp: 50, maxHp: 50, fatigue: 50, ailments: 0,
      skills: Array.from({ length: 14 }, () => ({ rank: 5, bonus: 20 })),
      equipped: [null, null, null, null, null, null], effects: {},
    },
    level: {
      width: 35, height: 35, isOpen: () => true, stairDirs: [],
      monsters: [{ type: 1, hp: 80, ...monster }], ...levelExtra,
    },
  };
}

test('chases one step every five ticks', () => {
  const state = makeState({ x: 13, y: 10 });
  const monster = state.level.monsters[0];
  const xs = [];
  for (let i = 0; i < 6; i++) {
    tickMonsters(state, 250, [row], roll);
    xs.push(monster.x);
  }
  assert.deepEqual(xs, [12, 12, 12, 12, 12, 11]);
});

test('ignores monsters beyond Manhattan distance 3', () => {
  const state = makeState({ x: 14, y: 10 });
  assert.equal(tickMonsters(state, 250, [row], roll).moved, false);
  assert.equal(state.level.monsters[0].x, 14);
});

test('adjacent monster strikes after more than 800 ms, then each second', () => {
  const state = makeState({ x: 11, y: 10 });
  const at = [];
  for (let i = 0; i < 12; i++) {
    if (tickMonsters(state, 250, [row], roll).attacked) at.push(state.now);
  }
  assert.deepEqual(at, [1250, 2250]);
});

test('takes the other axis when blocked, and never enters the first stair tile', () => {
  const walled = makeState({ x: 12, y: 11 }, { isOpen: (x, y) => !(x === 11 && y === 11) });
  tickMonsters(walled, 250, [row], roll);
  assert.deepEqual([walled.level.monsters[0].x, walled.level.monsters[0].y], [12, 10]);

  const stairs = makeState({ x: 17, y: 7 }, { stairDirs: [2, 1] });
  Object.assign(stairs.player, { x: 17, y: 4 });
  tickMonsters(stairs, 250, [row], roll);
  assert.equal(stairs.level.monsters[0].y, 6);
  Object.assign(stairs.level.monsters[0], { moveCooldown: 0 });
  Object.assign(stairs.player, { y: 3 });
  tickMonsters(stairs, 250, [row], roll);
  assert.equal(stairs.level.monsters[0].y, 6); // (17,5) is the north stair
});
