// Vectors from docs/spec/world.md, sections 4.4 and on. They come from
// simulating the original's code, not from the running game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JavaRandom } from '../src/javaRandom.js';
import { generateLevel } from '../src/sim/levelGen.js';
import { readData } from './helpers.js';

const data = {
  geom: readData('geomin.json'),
  monsters: readData('monstersin.json'),
  items: readData('itemsin.json'),
  spells: readData('spellsin.json'),
  drops: readData('droppeditemsin.json'),
};
const levels = Array.from({ length: 36 }, (_, i) => generateLevel(i + 2, data));
const at = (level) => levels[level - 2];

const PORTALS = {
  2: [17, 24], 4: [18, 20], 5: [17, 27], 6: [15, 18], 7: [8, 13], 8: [7, 6], 9: [29, 23],
  10: [9, 18], 11: [19, 21], 13: [9, 23], 14: [15, 18], 15: [28, 5], 16: [22, 18], 17: [20, 22],
  18: [18, 29], 19: [25, 25], 20: [27, 29], 22: [24, 24], 23: [21, 11], 24: [21, 29],
  25: [6, 22], 26: [9, 20], 27: [6, 22], 28: [24, 7], 29: [5, 28], 31: [14, 13], 32: [19, 14],
  33: [26, 22], 34: [30, 24], 35: [10, 13], 36: [28, 8], 37: [6, 24],
};
const CHAMPIONS = { 3: [24, 19], 12: [17, 23], 21: [26, 15], 30: [16, 6] };

function positions(tiles, bit) {
  const found = [];
  tiles.forEach((column, x) => column.forEach((flags, y) => {
    if (flags & bit) found.push([x, y]);
  }));
  return found;
}

test('level 2 matches the spec vector', () => {
  const { tiles, monsters, chests } = at(2);
  assert.equal(tiles.flat().filter((flags) => !(flags & 1)).length, 246);
  assert.equal(monsters.length, 15);
  assert.deepEqual(monsters.slice(0, 2), [
    { x: 7, y: 10, typeId: 2 },
    { x: 19, y: 24, typeId: 1 },
  ]);
  for (const [x0, y0, x1, y1] of [[7, 10, 9, 11], [15, 23, 19, 25]]) {
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) assert.equal(tiles[x][y] & 1, 0, `${x},${y}`);
    }
  }
  assert.deepEqual(chests.map((c) => [c.x, c.y, c.itemId]), [
    [15, 19, 55], [28, 15, 89], [30, 26, 87], [17, 24, 37], [5, 25, 17],
  ]);
});

test('level 2 takes 236 draws', (t) => {
  const next = t.mock.method(JavaRandom.prototype, 'next');
  generateLevel(2, data);
  // 27 room attempts x 6, then 16 corridors, 15 monsters, 15 weights, 28 for chests.
  assert.equal(next.mock.callCount(), 236);
});

test('level 21 has the two spell scrolls', () => {
  const scrolls = at(21).chests.filter((c) => c.itemId === 86);
  assert.deepEqual(
    scrolls.map((c) => [c.x, c.y, c.spellId]).sort((a, b) => a[0] - b[0]),
    [[13, 23, 23], [16, 16, 7]],
  );
});

test('every level has its portal or champion where the spec says', () => {
  for (const { level, tiles } of levels) {
    assert.deepEqual(positions(tiles, 8), PORTALS[level] ? [PORTALS[level]] : [], `portal ${level}`);
    assert.deepEqual(positions(tiles, 32), CHAMPIONS[level] ? [CHAMPIONS[level]] : [], `champion ${level}`);
  }
});

test('flags agree with the monster and chest lists', () => {
  for (const { level, tiles, monsters, chests } of levels) {
    const sorted = (list) => list.map(({ x, y }) => [x, y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    assert.deepEqual(positions(tiles, 2), sorted(monsters), `monsters ${level}`);
    assert.deepEqual(positions(tiles, 16), sorted(chests), `chests ${level}`);
    assert.equal(monsters.length, 15);
    assert.equal(chests.length, 5);
    for (const c of chests) {
      assert.ok(c.itemId >= 1 && c.itemId <= data.items.names.length, `item ${c.itemId}`);
      assert.equal(c.spellId > 0, c.itemId === 86, `spell on level ${level}`);
      assert.ok([0, 1, 2].includes(c.lock));
    }
  }
});
