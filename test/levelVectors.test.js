// Fingerprints of levels 2..37 as produced by a second, independent
// implementation of the original generator. A mismatch means the layout,
// monsters or chests changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { generateLevel } from '../src/sim/levelGen.js';
import { readData } from './helpers.js';

const expected = JSON.parse(readFileSync(new URL('./levelVectors.json', import.meta.url), 'utf8'));
const data = {
  geom: readData('geomin.json'), monsters: readData('monstersin.json'), items: readData('itemsin.json'),
  spells: readData('spellsin.json'), drops: readData('droppeditemsin.json'),
};

test('levels 2..37 match the reference fingerprints', () => {
  for (const [level, hash] of Object.entries(expected)) {
    const { tiles, monsters, chests } = generateLevel(Number(level), data);
    const canon = JSON.stringify({ level: Number(level), tiles, monsters, chests: chests.map(({ x, y, itemId, spellId, lock }) => ({ x, y, itemId, spellId, lock })) });
    assert.equal(createHash('sha256').update(canon).digest('hex').slice(0, 16), hash, `level ${level}`);
  }
});
