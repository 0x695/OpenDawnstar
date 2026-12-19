// Monster movement, aggro and attack timing (docs/spec/realtime.md, section 7).
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
//
// state = {
//   now,                   // ms clock owned by this module; start at 0
//   player,                // { x, y, ...the player shape in combat.js }
//   level: {
//     width, height,
//     isOpen(x, y),        // false for walls, NPCs and camp squares; monsters
//                          // are checked here, chests and bags do not block
//     stairDirs,           // directions (1 N, 2 E, 3 S, 4 W) of the level's stairs
//     monsters: [ { type, x, y, hp, moveCooldown, aiPhase, stamp, marks } ],
//                          // living monsters of the CURRENT level only;
//                          // new ones may omit the three timing fields
//   },
// }
// stats = monstersin.json `stats` (row index = type - 1)

import { monsterAttack } from './combat.js';

export const AGGRO_RANGE = 3;
export const WINDUP_MS = 800;
const CHASE_PERIOD = 5;

const DELTA = { 1: [0, -1], 2: [1, 0], 3: [0, 1], 4: [-1, 0] };
// Stair tile per direction, in the order the original tests them. Only the
// first direction the level has is blocked, even if it has two stairs.
const STAIR_TILES = [[1, 17, 5], [3, 17, 30], [4, 5, 17], [2, 30, 17]];

const monsterAt = (level, x, y) => level.monsters.find((m) => m.hp > 0 && m.x === x && m.y === y);

function isStairTile(level, x, y) {
  const stair = STAIR_TILES.find(([dir]) => level.stairDirs?.includes(dir));
  return Boolean(stair) && stair[1] === x && stair[2] === y;
}

function step(level, monster, dir) {
  if (!dir) return false;
  const x = monster.x + DELTA[dir][0];
  const y = monster.y + DELTA[dir][1];
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return false;
  if (!level.isOpen(x, y) || monsterAt(level, x, y) || isStairTile(level, x, y)) return false;
  monster.x = x;
  monster.y = y;
  return true;
}

// Returns true on the ticks where a step is attempted (every fifth).
export function chase(level, monster, targetX, targetY, roll) {
  const cooldown = monster.moveCooldown ?? 0;
  monster.aiPhase = 0;
  if (cooldown > 0) {
    monster.moveCooldown = cooldown >= CHASE_PERIOD - 1 ? 0 : cooldown + 1;
    return false;
  }
  const dx = Math.abs(targetX - monster.x);
  const dy = Math.abs(targetY - monster.y);
  const horizontal = monster.x < targetX ? 2 : monster.x > targetX ? 4 : 0;
  const vertical = monster.y < targetY ? 3 : monster.y > targetY ? 1 : 0;
  const horizontalFirst = dx !== dy ? dx > dy : roll(2) === 1;
  const [first, second] = horizontalFirst ? [horizontal, vertical] : [vertical, horizontal];
  if (!step(level, monster, first)) step(level, monster, second);
  monster.moveCooldown = 1;
  return true;
}

// True when an adjacent monster's wind-up has run out; restamps either way.
export function readyToStrike(monster, now) {
  if (!monster.aiPhase) {
    monster.aiPhase = 1;
    monster.stamp = now;
    return false;
  }
  if (now - monster.stamp <= WINDUP_MS) return false;
  monster.stamp = now;
  return true;
}

// One tick. Returns:
//   attacked     a blow landed ("Creature attacks!")
//   moved        a monster attempted a step (redraw the minimap)
//   attacks      [{ monster, ...monsterAttack result }], misses included
//   spawnMonsters  random monsters the caller must add (Snow Mirage)
export function tickMonsters(state, elapsedMs, stats, roll) {
  state.now += elapsedMs;
  const { level, player } = state;
  const { x: px, y: py } = player;
  const result = { attacked: false, moved: false, attacks: [], spawnMonsters: 0 };

  // x ascending, then y. Positions are read live, so a monster that steps to
  // an offset not yet scanned is processed again.
  for (let dx = -AGGRO_RANGE; dx <= AGGRO_RANGE; dx++) {
    for (let dy = -AGGRO_RANGE; dy <= AGGRO_RANGE; dy++) {
      const distance = Math.abs(dx) + Math.abs(dy);
      if (distance === 0 || distance > AGGRO_RANGE) continue;
      const monster = monsterAt(level, px + dx, py + dy);
      if (!monster) continue;
      if (distance > 1) {
        if (chase(level, monster, px, py, roll)) result.moved = true;
      } else if (readyToStrike(monster, state.now)) {
        const blow = monsterAttack(player, stats[monster.type - 1], roll);
        result.attacks.push({ monster, ...blow });
        result.spawnMonsters += blow.spawnMonsters;
        if (blow.outcome > 0) result.attacked = true;
      }
    }
  }
  return result;
}
