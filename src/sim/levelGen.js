// Generator for dungeon levels 2..37, reproducing the original's layouts,
// monsters and chests from the same java.util.Random stream. The order of the
// random calls is part of the behaviour: do not reorder them, and keep the ones
// whose results go unused. Pure: all game data is passed in.
// See docs/spec/world.md, section 4.

import { JavaRandom, javaAbsMod } from '../javaRandom.js';
import {
  CHAMPION_LEVELS, GIFT_CATEGORY, GIFT_SUBTYPE_BY_TIER, LOOT_COLUMNS,
  LOOT_TOP_COLUMN, MONSTER_BUCKET_LIMITS, MONSTER_TABLE, SCROLL_COLUMN,
  SCROLL_ITEM_ID, SCROLL_SPELL_COLUMN, TIER_BY_LEVEL,
} from './tables.js';

const SIZE = 35;
const ROOMS = 15;
const CHESTS = 5;

const WALL = 1;
const MONSTER = 2;
const PORTAL = 8;
const CHEST = 16;
const NPC = 32;

// Opening corridors by direction code (1=N, 2=E, 3=S, 4=W), with the inner end
// that gets connected to the rooms.
const OPENINGS = {
  1: { x0: 17, y0: 0, x1: 17, y1: 4, end: { x: 17, y: 4 } },
  2: { x0: 30, y0: 17, x1: 34, y1: 17, end: { x: 30, y: 17 } },
  3: { x0: 17, y0: 30, x1: 17, y1: 34, end: { x: 17, y: 30 } },
  4: { x0: 0, y0: 17, x1: 4, y1: 17, end: { x: 4, y: 17 } },
};

// M(d) and R(d) of the spec.
const mod = (rng, d) => javaAbsMod(rng.nextInt(), d);
const roll = (rng, d) => 1 + mod(rng, d);

// Clears the inclusive rectangle between two corners given in any order,
// leaving portal and champion tiles alone.
function carve(tiles, ax, ay, bx, by) {
  for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) {
    for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) {
      if (tiles[x][y] !== PORTAL && tiles[x][y] !== NPC) tiles[x][y] = 0;
    }
  }
}

function randomRoom(rng) {
  // Sizes and positions take abs before the modulo, unlike M(d).
  const draw = (d) => Math.abs(rng.nextInt()) % d;
  const w = 2 + draw(4);
  const h = 2 + draw(4);
  const x0 = 3 + draw(29 - (w - 1));
  const y0 = 3 + draw(29 - (h - 1));
  const door = { x: x0 + draw(w), y: y0 + draw(h) };
  return { x0, y0, w, h, door };
}

// A room fits if the rectangle grown by one tile holds no plain floor.
function fits(tiles, { x0, y0, w, h }) {
  for (let x = Math.max(x0 - 1, 0); x <= Math.min(x0 + w, SIZE - 1); x++) {
    for (let y = Math.max(y0 - 1, 0); y <= Math.min(y0 + h, SIZE - 1); y++) {
      if (tiles[x][y] === 0) return false;
    }
  }
  return true;
}

// Each point, in order, gets one L-shaped corridor to the nearest later point.
function connect(tiles, points, rng) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    let b = null;
    let best = Infinity;
    for (let j = i + 1; j < points.length; j++) {
      const d = (points[j].x - a.x) ** 2 + (points[j].y - a.y) ** 2;
      if (d < best) {
        best = d;
        b = points[j];
      }
    }
    if (!b) continue;
    if (mod(rng, 2) === 0) {
      carve(tiles, a.x, a.y, b.x, a.y);
      carve(tiles, b.x, a.y, b.x, b.y);
    } else {
      carve(tiles, a.x, a.y, a.x, b.y);
      carve(tiles, a.x, b.y, b.x, b.y);
    }
  }
}

function monsterType(rng, tier) {
  const r = roll(rng, 10);
  const bucket = MONSTER_BUCKET_LIMITS.findIndex((limit) => r <= limit);
  return MONSTER_TABLE[tier - 1][bucket < 0 ? MONSTER_BUCKET_LIMITS.length : bucket];
}

function giftItem(rng, items, subtype) {
  let first = -1;
  let last = -1;
  items.typeGroup.forEach((group, i) => {
    if (group !== GIFT_CATEGORY || items.subType[i] !== subtype) return;
    if (first < 0) first = i;
    last = i;
  });
  return { itemId: 1 + first + mod(rng, last - first + 1), spellId: 0 };
}

// Best of two percentile rolls picks the column, tier plus a d10 picks the row.
function lootItem(rng, grid, tier) {
  const first = roll(rng, 100);
  const best = Math.max(first, roll(rng, 100));
  const column = LOOT_COLUMNS.find((c) => best <= c.limit)?.column ?? LOOT_TOP_COLUMN;
  const row = Math.min(Math.max(roll(rng, 10) + tier - 2, 0), grid.length - 1);
  const itemId = grid[row][column];
  const scroll = column === SCROLL_COLUMN && itemId === SCROLL_ITEM_ID;
  return { itemId, spellId: scroll ? grid[row][SCROLL_SPELL_COLUMN] : 0 };
}

// seed: only for the custom-dungeon browser; the game always uses level * 8000.
export function generateLevel(level, data, seed = level * 8000) {
  if (!Number.isInteger(level) || level < 2 || level > 37) {
    throw new RangeError(`level must be 2..37, got ${level}`);
  }
  const tier = TIER_BY_LEVEL[level - 2];
  const rng = new JavaRandom(seed);
  const tiles = Array.from({ length: SIZE }, () => new Array(SIZE).fill(WALL));
  const points = [];

  // Openings come first: they make rooms near those edges get rejected.
  for (const dir of data.geom[level - 1].slice(4, 6)) {
    const opening = OPENINGS[dir];
    if (!opening) continue;
    carve(tiles, opening.x0, opening.y0, opening.x1, opening.y1);
    points.push(opening.end);
  }

  const rooms = [];
  let special = false;
  while (rooms.length < ROOMS) {
    const room = randomRoom(rng);
    if (!fits(tiles, room)) continue;
    const { x0, y0, w, h, door } = room;
    carve(tiles, x0, y0, x0 + w - 1, y0 + h - 1);
    rooms.push(room);
    points.push(door);

    // The first room after the first that is large enough, and whose centre is
    // not its door, gets the champion or the camp portal.
    if (rooms.length < 2 || special || w < 3 || h < 3) continue;
    const cx = x0 + (w >> 1);
    const cy = y0 + (h >> 1);
    if (cx === door.x && cy === door.y) continue;
    tiles[cx][cy] |= CHAMPION_LEVELS.includes(level) ? NPC : PORTAL;
    special = true;
  }

  connect(tiles, points, rng);

  const monsters = rooms.map(({ door: { x, y } }) => {
    const typeId = monsterType(rng, tier);
    tiles[x][y] |= MONSTER;
    return { x, y, typeId };
  });

  // Chests go to the five heaviest rooms; the sort is stable, so equal weights
  // keep room order.
  const richest = rooms
    .map((room) => ({ room, weight: roll(rng, 1000) }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, CHESTS);

  const chests = richest.map(({ room }, i) => {
    const loot = i === 0
      ? giftItem(rng, data.items, GIFT_SUBTYPE_BY_TIER[tier - 1])
      : lootItem(rng, data.drops.grid, tier);
    // The original's re-roll of x, y can never trigger, so it is left out.
    const x = room.x0 + mod(rng, room.w);
    const y = room.y0 + mod(rng, room.h);
    const lock = mod(rng, 3);
    tiles[x][y] |= CHEST;
    return { x, y, ...loot, lock };
  });

  return { level, tiles, monsters, chests };
}
