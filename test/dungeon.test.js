import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDungeon } from '../src/dungeonGenReal.js';
import { readData } from './helpers.js';

const monstersRaw = readData('monstersin.json');
const monsters = monstersRaw.names.map((name, i) => ({ name, stats: monstersRaw.stats[i] }));
const items = readData('itemsin.json').names.map((name, index) => ({ name, index }));

test('every dungeon generates, and the same way each time', () => {
  for (let index = 1; index <= 37; index++) {
    const a = generateDungeon(index, monsters, items);
    const b = generateDungeon(index, monsters, items);
    assert.equal(a.index, index);
    assert.deepEqual(a, b, `dungeon ${index} is not deterministic`);
  }
});
