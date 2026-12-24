// Camping, rest, disturbance, spawning and the post-accusation ambush waves
// (docs/spec/realtime.md, sections 8 and 9).
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n and time
// enters only as elapsedMs. Functions mutate the objects passed in.
//
// world = createWorld() from world.js
// pos   = { level, x, y }                    // the player's dungeon level and tile
// player = {
//   level,                                   // character level, not dungeon level
//   hp, maxHp, magicka, maxMagicka, fatigue, maxFatigue,
//   ailments,                                // bit (id - 1) per ailment
//   safeCamp, increaseHarm, increaseArmor,
//   specialEncounterResolved,                // type 41 dealt with, or ambush begun
//   inventory,                               // [{ id, ... }], 1-based ids; optional
// }
// camp   = { mode: null | 'resting' | 'safe' | 'roamer', elapsedMs }
// ambush = { seconds, correct }              // correct: the traitor was named
//
// Spawned monsters are appended to world.level(id).monsters and also returned:
//   { id, name, type, typeIdx, x, y, home, hp, maxHp, alive }
// Messages are entries of MESSAGES in messages.js, for showMessage(), or null.

import { flagsAt, levelSize, CAMP_LEVEL, WALL, MONSTER, PORTAL, NPC } from './world.js';
import { MONSTER_TABLE, MONSTER_BUCKET_LIMITS, TIER_BY_LEVEL } from './tables.js';
import { MESSAGES } from './messages.js';

export const DISTURB_MS = 2500;
export const REST_MS = 5000;
export const ROAMER_TYPE = 41;

// Going back to camp by any route (portal, warp, death) takes a live roaming
// Gehenoth off the level left behind.
export function removeRoamer(world, levelId) {
  if (levelId === CAMP_LEVEL) return;
  for (const monster of world.level(levelId).monsters) {
    if (monster.alive && monster.type === ROAMER_TYPE) monster.alive = false;
  }
}
export const FINAL_BOSS_TYPE = 42;
export const AMBUSH_MONSTER_LIMIT = 5;

const CAMP_WARD_ITEM = 96;
const AILMENT_WINTER_WORN = 8;
const AILMENTS_REST_CANNOT_CURE = [4, 5];

// Tried in this order. The last is three tiles south, as in the original.
const SPAWN_OFFSETS = [[-1, 0], [1, 0], [0, -1], [0, 1], [0, 3]];

// [second, tier]
export const AMBUSH_CORRECT = [
  [3, 4], [20, 16], [35, 7], [38, 18], [53, 12], [68, 20], [70, 22], [85, 24],
  [100, 26], [115, 28], [117, 30], [127, 31], [132, 32],
];
export const AMBUSH_WRONG = [
  [5, 4], [16, 16], [28, 8], [38, 20], [42, 21], [55, 22], [66, 23], [77, 24],
  [88, 25], [99, 26], [105, 27], [115, 28], [118, 29], [127, 30], [132, 31],
];
export const BOSS_SECOND = 140;

function canSpawnAt(world, level, x, y, avoid) {
  const size = levelSize(level);
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  if (avoid && avoid.x === x && avoid.y === y) return false;
  return !(flagsAt(world, level, x, y) & (WALL | MONSTER | PORTAL | NPC));
}

// Spawns one monster beside pos. kind: null for the level's own tier, 41 or 42
// for that monster type, any other number for that TIER (not type).
// Returns the monster, or null if no tile was free (nothing is rolled then).
// avoid: a tile to leave empty (the player's).
export function spawnMonsterNear(world, pos, kind, roll, avoid = null) {
  const spot = SPAWN_OFFSETS
    .map(([dx, dy]) => [pos.x + dx, pos.y + dy])
    .find(([x, y]) => canSpawnAt(world, pos.level, x, y, avoid));
  if (!spot) return null;

  let typeIdx = kind;
  if (kind !== ROAMER_TYPE && kind !== FINAL_BOSS_TYPE) {
    const levelTier = pos.level === CAMP_LEVEL ? 1 : TIER_BY_LEVEL[pos.level - 2];
    const tier = Math.min(Math.max(kind ?? levelTier, 1), MONSTER_TABLE.length);
    const n = roll(10);
    const bucket = MONSTER_BUCKET_LIMITS.findIndex((limit) => n <= limit);
    typeIdx = MONSTER_TABLE[tier - 1][bucket < 0 ? MONSTER_BUCKET_LIMITS.length : bucket];
  }

  const { name, stats } = world.data.monsters[typeIdx - 1];
  const hp = Math.max(1, stats[14] & 0xFF);
  const { monsters } = world.level(pos.level);
  // Ids stay unique after a reload has dropped dead spawns.
  let n = monsters.length;
  while (monsters.some((m) => m.id === `s${n}`)) n++;
  const monster = {
    id: `s${n}`, name, type: typeIdx, typeIdx,
    x: spot[0], y: spot[1], home: { x: spot[0], y: spot[1] }, hp, maxHp: hp, alive: true,
  };
  monsters.push(monster);
  return monster;
}

// Recovery at the end of a camp. disturbed gives two thirds.
// Returns { lostSafeCamping, cured: [ailment ids] }.
export function rest(player, disturbed, roll) {
  const winterWorn = Boolean(player.ailments & (1 << (AILMENT_WINTER_WORN - 1)));
  for (const [stat, max] of [['hp', 'maxHp'], ['magicka', 'maxMagicka'], ['fatigue', 'maxFatigue']]) {
    let gain = player[max] - player[stat];
    if (disturbed) gain = Math.trunc(2 * gain / 3);
    if (winterWorn) gain = Math.trunc(3 * gain / 4);
    player[stat] += gain;
  }
  player.increaseHarm = false;
  player.increaseArmor = false;
  player.safeCamp = false;

  let lostSafeCamping = false;
  if (roll(100) <= 10) {
    const slot = player.inventory?.findIndex((e) => e.id === CAMP_WARD_ITEM) ?? -1;
    if (slot >= 0) {
      player.inventory.splice(slot, 1);
      lostSafeCamping = true;
    }
  }

  const cured = [];
  for (let id = 1; id <= 8; id++) {
    if (AILMENTS_REST_CANNOT_CURE.includes(id)) continue;
    // Rolled for every ailment, active or not.
    if (roll(100) > 25) continue;
    if (player.ailments & (1 << (id - 1))) cured.push(id);
    player.ailments &= ~(1 << (id - 1));
  }
  return { lostSafeCamping, cured };
}

export const createCamp = () => ({ mode: null, elapsedMs: 0 });

// The camp key. monsterInView: computeVisibility().monsterInView.
// Returns { started, message }.
export function requestCamp(camp, { player, pos, monsterInView }, roll) {
  if (monsterInView) return { started: false, message: MESSAGES.cannotCamp };
  let mode = player.safeCamp ? 'safe' : 'resting';
  // The roll is made even in the camp level, which then overrides it.
  if (!player.specialEncounterResolved && player.level > 3 && roll(10) === 1) mode = 'roamer';
  if (pos.level === CAMP_LEVEL) mode = 'safe';
  camp.mode = mode;
  camp.elapsedMs = 0;
  return { started: true, message: null };
}

// One tick of camping. While `camping` is true the caller skips the rest of the
// tick (monsters do not move). On the tick it turns false, the normal tick runs
// and a queued move waits one more tick.
// Returns { camping, outcome: null | 'disturbed' | 'complete', monsters, message }.
export function tickCamp(camp, elapsedMs, { world, pos, player }, roll) {
  const result = { camping: false, outcome: null, monsters: [], message: null };
  if (!camp.mode) return result;
  camp.elapsedMs += elapsedMs;
  result.camping = true;

  let disturbed = false;
  if (camp.mode === 'safe') {
    if (camp.elapsedMs <= REST_MS) return result;
  } else {
    if (camp.elapsedMs <= DISTURB_MS) return result;
    if (camp.mode !== 'roamer' && roll(10) !== 1) {
      camp.mode = 'safe';
      return result;
    }
    disturbed = true;
  }

  rest(player, disturbed, roll);
  if (disturbed) {
    const monster = spawnMonsterNear(world, pos, camp.mode === 'roamer' ? ROAMER_TYPE : null, roll);
    if (monster) result.monsters.push(monster);
  }
  camp.mode = null;
  camp.elapsedMs = 0;
  result.camping = false;
  result.outcome = disturbed ? 'disturbed' : 'complete';
  result.message = disturbed ? MESSAGES.restDisturbed : MESSAGES.restComplete;
  return result;
}

// Begins the waves after the accusation. The caller also moves the player to
// level 1 (9,9) and sets player.specialEncounterResolved.
export const createAmbush = (correct) => ({ seconds: 1, correct });

// Call once per second while not paused (also while camping or dead). `pos` is
// only used for its level; `avoid` is the player's tile if they are there.
// Returns { monsters, message, gameOver }.
export function tickAmbushSecond(ambush, { world, pos, avoid = null }, roll) {
  const result = { monsters: [], message: null, gameOver: false };
  const second = ++ambush.seconds;
  const wave = (ambush.correct ? AMBUSH_CORRECT : AMBUSH_WRONG).find(([at]) => at === second);
  const kind = second === BOSS_SECOND ? FINAL_BOSS_TYPE : wave?.[1];
  if (!kind) return result;

  let monster = null;
  // The original retries forever; the cap only guards a full level.
  for (let tries = 0; !monster && tries < 1000; tries++) {
    const x = 1 + roll(17);
    const y = 1 + roll(17);
    monster = spawnMonsterNear(world, { level: pos.level, x, y }, kind, roll, avoid);
  }
  if (monster) result.monsters.push(monster);

  const living = world.level(pos.level).monsters.filter((m) => m.alive !== false && m.hp > 0);
  if (living.length > AMBUSH_MONSTER_LIMIT) result.gameOver = true;
  else result.message = MESSAGES.enemyArrived;
  return result;
}
