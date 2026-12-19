// The 37 levels as one world: the camp, the generated dungeons, how they link,
// and what a step or a look finds, including across level borders.
// Pure: all game data is passed in. See docs/spec/world.md, sections 1 to 6.

import { generateLevel } from './levelGen.js';
import { CHAMPION_LEVELS } from './tables.js';

export const WALL = 1;
export const MONSTER = 2;
export const BAG = 4;
export const PORTAL = 8;
export const CHEST = 16;
export const NPC = 32;
export const GATE = 64; // seen across a camp border, never stored

export const CAMP_LEVEL = 1;
export const LAST_LEVEL = 37;

// facing: 1 = north (-y), 2 = east (+x), 3 = south (+y), 4 = west (-x)
export const FACING_DELTA = { 1: [0, -1], 2: [1, 0], 3: [0, 1], 4: [-1, 0] };

export const NEW_GAME_START = Object.freeze({ level: 1, x: 9, y: 9, facing: 1 });
// Where death and the camp portals put the player: facing Eustacia.
export const RETURN_POINT = Object.freeze({ level: 1, x: 13, y: 6, facing: 4 });

const AREA_NAMES = [
  'North Creek', 'Ice Spike', 'Blind Fjord', 'Slipneck Fjord', 'Troll Pace', 'Ice Tribe Haven',
  'Dawnstar Run', 'Massacre Caves', 'Frostheim', 'Glacier Run', 'Troll Hole', 'Ice Council',
];
const CHAMPIONS = ['Alhavara', 'Beatrice', 'Chung', 'Delacroix']; // in CHAMPION_LEVELS order

const PEDDLERS = [
  { name: 'Weapon Peddler', x: 12, y: 12, wares: [1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 17, 18, 19, 20] },
  { name: 'Heavy Armor Peddler', x: 6, y: 11, wares: [22, 23, 24, 25, 32, 33, 34, 35, 47, 48, 49, 50] },
  { name: 'Light Armor Peddler', x: 7, y: 7, wares: [27, 28, 29, 30, 37, 38, 39, 40, 42, 43, 44, 45] },
  { name: "Jakar's", x: 12, y: 8, wares: [87, 88, 89, 90, 91, 93, 94, 95, 96] },
];

export function levelSize(level) {
  return level === CAMP_LEVEL ? 19 : 35;
}

export function levelName(level) {
  if (level === CAMP_LEVEL) return 'Dawnstar';
  const part = (level - 2) % 3;
  return AREA_NAMES[Math.floor((level - 2) / 3)] + (part ? ` ${part + 1}` : '');
}

// The hand-carved camp, x-major like the generated levels.
function campTiles() {
  const tiles = Array.from({ length: 19 }, () => new Array(19).fill(WALL));
  for (let n = 0; n < 19; n++) tiles[n][9] = tiles[9][n] = 0;
  for (let n = 4; n < 15; n++) tiles[4][n] = tiles[14][n] = tiles[n][4] = tiles[n][14] = 0;
  const rooms = [
    [5, 6], [6, 6], [7, 6], [7, 5], [7, 7], [12, 6], [13, 6], [12, 8],
    [8, 8], [10, 8], [8, 10], [10, 10], [11, 12], [11, 13], [12, 12], [5, 11], [6, 11],
  ];
  for (const [x, y] of rooms) tiles[x][y] = 0;
  return tiles;
}

function buildCamp() {
  const tiles = campTiles();
  const npcs = PEDDLERS.map((p, i) => ({ ...p, id: `npc${i}`, dialogueGroup: i, type: 'peddler' }));
  npcs.push({ id: 'eustacia', name: 'Eustacia', x: 12, y: 6, dialogueGroup: 4, type: 'eustacia' });
  for (const { x, y } of npcs) tiles[x][y] |= NPC;
  return { id: CAMP_LEVEL, size: 19, tiles, monsters: [], chests: [], npcs };
}

function buildDungeon(id, data) {
  const generated = generateLevel(id, data, data.seeds?.[id]); // seeds: custom dungeons only
  const monsters = generated.monsters.map(({ x, y, typeId }, i) => {
    const { name, stats } = data.monsters[typeId - 1];
    const hp = Math.max(1, stats[14] & 0xFF);
    // `type` is the field sim/monsterAI.js reads; `home` is where it was generated.
    return { id: `m${i}`, name, type: typeId, typeIdx: typeId, x, y, home: { x, y }, hp, maxHp: hp, alive: true };
  });
  const chests = generated.chests.map(({ x, y, itemId, spellId, lock }, i) => (
    { id: `c${i}`, x, y, itemIndex: itemId - 1, spellId, lock, opened: false }
  ));
  const npcs = [];
  const champion = CHAMPION_LEVELS.indexOf(id);
  if (champion >= 0) {
    generated.tiles.forEach((column, x) => column.forEach((flags, y) => {
      if (!(flags & NPC)) return;
      npcs.push({
        id: `champion${champion}`, name: CHAMPIONS[champion], x, y,
        dialogueGroup: 5 + champion, type: 'champion', championIdx: champion,
      });
    }));
  }
  return { id, size: 35, tiles: generated.tiles, monsters, chests, npcs };
}

// data: { geom, monsters: [{name, stats}], items, drops }.
// saved: what worldChanges() returned earlier, per level.
export function createWorld(data, saved = {}) {
  const loaded = new Map();
  return {
    data,
    saved,
    loaded,
    level(id) {
      let level = loaded.get(id);
      if (level) return level;
      level = id === CAMP_LEVEL ? buildCamp() : buildDungeon(id, data);
      const { dead = [], opened = [], moved = {}, spawned = [], bags = [] } = saved[id] || {};
      for (const m of level.monsters) {
        if (dead.includes(m.id)) { m.alive = false; m.hp = 0; }
        else if (moved[m.id]) {
          const [x, y, hp, marks] = moved[m.id];
          Object.assign(m, { x, y, hp }, marks && { marks: { ...marks } });
        }
      }
      // Dropped bags (sim/inventory.js); copied so the save stays as loaded.
      level.bags = bags.map((bag) => ({ ...bag, items: bag.items.map((e) => ({ ...e })) }));
      for (const c of level.chests) c.opened = opened.includes(c.id);
      for (const [monsterId, type, x, y, hp, marks] of spawned) {
        const { name, stats } = data.monsters[type - 1];
        level.monsters.push({
          id: monsterId, name, type, typeIdx: type, x, y, home: { x, y },
          hp, maxHp: Math.max(1, stats[14] & 0xFF), alive: true, ...(marks && { marks: { ...marks } }),
        });
      }
      loaded.set(id, level);
      return level;
    },
  };
}

// Camp disturbances and ambushes add monsters the generator does not make.
const isSpawned = (m) => String(m.id).startsWith('s');

// Dead monsters, opened chests, monsters that walked, were hurt or carry a
// spell's mark ([x, y, hp, marks?]), living spawned ones
// ([id, type, x, y, hp, marks?]) and dropped bags, for every level visited now
// or earlier.
export function worldChanges(world) {
  const changes = { ...world.saved };
  const marked = (m) => (m.marks ? [m.marks] : []);
  for (const [id, level] of world.loaded) {
    const generated = level.monsters.filter((m) => !isSpawned(m));
    const dead = generated.filter((m) => !m.alive).map((m) => m.id);
    const opened = level.chests.filter((c) => c.opened).map((c) => c.id);
    const moved = Object.fromEntries(generated
      .filter((m) => m.alive && (m.x !== m.home.x || m.y !== m.home.y || m.hp !== m.maxHp || m.marks))
      .map((m) => [m.id, [m.x, m.y, m.hp, ...marked(m)]]));
    const hasMoved = Object.keys(moved).length > 0;
    const spawned = level.monsters.filter((m) => isSpawned(m) && m.alive)
      .map((m) => [m.id, m.type, m.x, m.y, m.hp, ...marked(m)]);
    const { bags = [] } = level;
    if (dead.length || opened.length || hasMoved || spawned.length || bags.length) {
      changes[id] = hasMoved ? { dead, opened, moved } : { dead, opened };
      if (spawned.length) changes[id].spawned = spawned;
      if (bags.length) changes[id].bags = bags;
    } else delete changes[id];
  }
  return changes;
}

const inside = (size, x, y) => x >= 0 && x < size && y >= 0 && y < size;

// Turns coordinates up to one border away into {level, x, y}, or null if
// nothing is there. Only one axis is carried over, so diagonals are nothing.
export function locate(geom, level, x, y) {
  const size = levelSize(level);
  if (inside(size, x, y)) return { level, x, y };
  const dir = x < 0 ? 4 : x >= size ? 2 : y < 0 ? 1 : 3;
  const next = geom[level - 1][dir - 1];
  if (next < 0) return null;
  const nextSize = levelSize(next);
  // The camp is narrower than a dungeon: its arms meet their middle.
  const shift = level === CAMP_LEVEL || next === CAMP_LEVEL ? (nextSize - size) / 2 : 0;
  let nx = x;
  let ny = y;
  if (dir === 4) { nx += nextSize; ny += shift; }
  else if (dir === 2) { nx -= size; ny += shift; }
  else if (dir === 1) { ny += nextSize; nx += shift; }
  else { ny -= size; nx += shift; }
  return inside(nextSize, nx, ny) ? { level: next, x: nx, y: ny } : null;
}

export function monsterAt(world, { level, x, y }) {
  return world.level(level).monsters.find((m) => m.alive && m.x === x && m.y === y);
}
export function chestAt(world, { level, x, y }) {
  return world.level(level).chests.find((c) => !c.opened && c.x === x && c.y === y);
}
export function npcAt(world, { level, x, y }) {
  return world.level(level).npcs.find((n) => n.x === x && n.y === y);
}

// Current tile flags inside a level.
export function flagsAt(world, level, x, y) {
  const at = { level, x, y };
  let flags = world.level(level).tiles[x][y] & ~(MONSTER | CHEST);
  if (world.level(level).bags?.some((b) => b.x === x && b.y === y)) flags |= BAG;
  if (monsterAt(world, at)) flags |= MONSTER;
  if (chestAt(world, at)) flags |= CHEST;
  return flags;
}

// What the view and minimap of a player in `level` show at x, y, which may lie
// past a border. Monsters over there are not shown.
export function viewFlags(world, level, x, y) {
  const size = levelSize(level);
  if (inside(size, x, y)) return flagsAt(world, level, x, y);
  const there = locate(world.data.geom, level, x, y);
  if (!there) return WALL;
  const flags = flagsAt(world, there.level, there.x, there.y);
  const past = x < 0 || x >= size ? x : y;
  const secondPast = past === -2 || past === size + 1;
  const campBorder = level === CAMP_LEVEL || there.level === CAMP_LEVEL;
  if (campBorder && secondPast && flags === 0) return GATE;
  return flags & ~MONSTER;
}

// The tile next to pos in direction dir, and what stands on it.
export function lookAhead(world, pos, dir = pos.facing) {
  const [dx, dy] = FACING_DELTA[dir];
  const at = locate(world.data.geom, pos.level, pos.x + dx, pos.y + dy);
  if (!at || (world.level(at.level).tiles[at.x][at.y] & WALL)) return { at: null };
  return { at, monster: monsterAt(world, at), chest: chestAt(world, at), npc: npcAt(world, at) };
}

// One step in direction dir. Stepping back keeps the facing and, unlike a step
// forward, starts no encounter.
export function step(world, pos, dir = pos.facing, back = false) {
  const { at, monster, chest, npc } = lookAhead(world, pos, dir);
  const blocked = { kind: 'blocked' };
  if (!at) return blocked;
  if (monster) return back ? blocked : { kind: 'monster', monster };
  if (chest && !back) return { kind: 'chest', chest };
  if (npc) return back ? blocked : { kind: 'npc', npc };
  const next = { ...at, facing: pos.facing };
  if (world.level(at.level).tiles[at.x][at.y] & PORTAL) {
    return { kind: 'portal', pos: { ...RETURN_POINT }, mark: next };
  }
  return { kind: 'move', pos: next };
}

// Where someone walking in from the camp side would arrive.
export function entryPosition(geom, level) {
  if (level === CAMP_LEVEL) return { ...RETURN_POINT };
  const towardCamp = [2, 11, 20, 29].includes(level) ? CAMP_LEVEL : level - 1;
  const dir = geom[level - 1].indexOf(towardCamp) + 1;
  const [x, y, facing] = { 1: [17, 0, 3], 2: [34, 17, 4], 3: [17, 34, 1], 4: [0, 17, 2] }[dir];
  return { level, x, y, facing };
}

// The position a save asks for, or a safe one if it has none or a bad one. A
// monster may share the tile: warps do not look before they land.
export function savedPosition(world, saved) {
  const level = saved.level >= CAMP_LEVEL && saved.level <= LAST_LEVEL ? saved.level : CAMP_LEVEL;
  const { x, y, facing } = saved.pos || {};
  const ok = level === saved.level && inside(levelSize(level), x, y)
    && !(flagsAt(world, level, x, y) & (WALL | NPC));
  return ok ? { level, x, y, facing: FACING_DELTA[facing] ? facing : 1 } : entryPosition(world.data.geom, level);
}
