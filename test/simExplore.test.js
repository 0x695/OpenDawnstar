import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reveal, isSeen, coverage, sanitize } from '../src/sim/explore.js';
import { WALL } from '../src/sim/world.js';

// 9x9, open except a wall column at x = 4 (with a gap nowhere).
function grid() {
  const tiles = Array.from({ length: 9 }, () => new Array(9).fill(0));
  for (let y = 0; y < 9; y++) tiles[4][y] = WALL;
  return tiles;
}

test('reveal marks the player tile and near floor', () => {
  const e = {};
  assert.equal(reveal(e, 2, grid(), 1, 4, 3), true);
  assert.ok(isSeen(e, 2, 9, 1, 4));
  assert.ok(isSeen(e, 2, 9, 3, 4));
});

test('a wall is seen but hides what is behind it', () => {
  const e = {};
  reveal(e, 2, grid(), 2, 4, 5);
  assert.ok(isSeen(e, 2, 9, 4, 4));
  assert.ok(!isSeen(e, 2, 9, 5, 4));
  assert.ok(!isSeen(e, 2, 9, 6, 4));
});

test('revealing again reports no change; coverage grows', () => {
  const e = {};
  reveal(e, 2, grid(), 2, 4, 3);
  const c = coverage(e, 2, 9);
  assert.equal(reveal(e, 2, grid(), 2, 4, 3), false);
  reveal(e, 2, grid(), 1, 1, 3);
  assert.ok(coverage(e, 2, 9) > c);
  assert.equal(coverage(e, 3, 9), 0);
});

test('sanitize keeps only valid strings', () => {
  assert.deepEqual(sanitize({ 2: '0101', 3: 'x', 4: 5 }), { 2: '0101' });
  assert.deepEqual(sanitize(null), {});
});
