// Fog of war for the full map (a Phase 2 extra, not in the original).
// explored = { [level]: string of '0'/'1', one per tile, index x * size + y }.
// Plain JSON, kept in progress.explored (docs/spec/state.md). Absent = nothing seen.
// Pure: no DOM or storage.

import { WALL } from './world.js';

export const SIGHT = 5;

export const createExplored = () => ({});

const emptyLevel = (size) => '0'.repeat(size * size);

export function isSeen(explored, level, size, x, y) {
  const s = explored[level];
  return Boolean(s) && s[x * size + y] === '1';
}

// Tiles on the line from (x0,y0) to (x1,y1), start excluded.
function line(x0, y0, x1, y1) {
  const out = [];
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    out.push([x, y]);
  }
  return out;
}

// Marks what the player at (x,y) can see: every tile within `radius` whose line
// from the player is not cut by a wall; the wall that stops it is seen too.
// tiles[x][y] holds flags. Returns true if anything new was seen.
export function reveal(explored, level, tiles, x, y, radius = SIGHT) {
  const size = tiles.length;
  const cells = (explored[level] ?? emptyLevel(size)).split('');
  let changed = false;
  const mark = (tx, ty) => {
    const i = tx * size + ty;
    if (cells[i] !== '1') { cells[i] = '1'; changed = true; }
  };
  mark(x, y);
  for (let tx = Math.max(0, x - radius); tx <= Math.min(size - 1, x + radius); tx++) {
    for (let ty = Math.max(0, y - radius); ty <= Math.min(size - 1, y + radius); ty++) {
      if ((tx - x) ** 2 + (ty - y) ** 2 > radius * radius + 1) continue;
      for (const [lx, ly] of line(x, y, tx, ty)) {
        mark(lx, ly);
        if (tiles[lx][ly] & WALL) break;
      }
    }
  }
  if (changed) explored[level] = cells.join('');
  return changed;
}

// How much of a level has been seen, 0..1 (walls included).
export function coverage(explored, level, size) {
  const s = explored[level];
  if (!s) return 0;
  let n = 0;
  for (const c of s) if (c === '1') n++;
  return n / (size * size);
}

// Drops malformed entries of a stored value.
export function sanitize(stored) {
  const out = {};
  if (stored && typeof stored === 'object') {
    for (const [k, v] of Object.entries(stored)) {
      if (typeof v === 'string' && /^[01]+$/.test(v)) out[k] = v;
    }
  }
  return out;
}
