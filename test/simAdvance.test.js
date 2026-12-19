import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as advance from '../src/sim/advance.js';
import { startingSpells } from '../src/sim/magic.js';
import { readData } from './helpers.js';

const charin = readData('charin.json');
const make = (classIndex) => advance.createStats(charin.classStats[classIndex]);

test('governing attributes match the class data', () => {
  assert.deepEqual(advance.SKILL_ATTRIBUTE, charin.skillBase.map((slot) => slot / 2));
});

test('new characters have the maxima and spells of the spec table', () => {
  const expected = [
    [45, 30, 170, []], [35, 75, 150, [11, 21]], [50, 30, 170, []], [30, 50, 140, [16]],
    [50, 30, 170, []], [30, 75, 140, [1, 6, 11]], [35, 62, 150, [1, 11]],
  ];
  expected.forEach(([hp, mp, ft, spellIds], classIndex) => {
    const player = make(classIndex);
    assert.deepEqual([player.hp, player.magicka, player.fatigue], [hp, mp, ft], `class ${classIndex}`);
    assert.deepEqual([player.maxHp, player.maxMagicka, player.maxFatigue], [hp, mp, ft]);
    assert.deepEqual(startingSpells(player.skillPairs),
      { knownSpellIds: spellIds, readiedSpell: spellIds[0] ?? null });
    assert.equal(player.skillPairs.length, 14);
  });
});

test('a rank needs more than 10 xp and marks the governing attribute', () => {
  const player = make(0);
  const rank = player.skillPairs[7][0];
  assert.deepEqual(advance.gainSkillExp(player, 7, 10), { skillUps: 0, levelUp: false });
  assert.deepEqual(advance.gainSkillExp(player, 7), { skillUps: 1, levelUp: false });
  assert.deepEqual([player.skillPairs[7][0], player.skillPairs[7][2], player.levelXp], [rank + 1, 1, 1]);
  assert.deepEqual(advance.levelUpChoices(player), [3]); // Light Armor -> AGI
  assert.deepEqual(advance.gainSkillExp(player, -1), { skillUps: 0, levelUp: false });
});

test('level experience 10 makes one level-up pending, applied with 3/2/1', () => {
  const player = make(0);
  player.levelXp = 9;
  player.hp = 5;
  assert.equal(advance.applyLevelUp(player, [0, 0, 0]), null);
  assert.equal(advance.gainSkillExp(player, 0, 11).levelUp, true);
  assert.equal(advance.gainSkillExp(player, 0).levelUp, false);
  assert.equal(player.level, 2);
  assert.equal(advance.applyLevelUp(player, [0, 0, 1]), null); // INT not offered
  assert.equal(advance.applyLevelUp(player, [0, 0]), null);

  const str = player.attrs[0];
  assert.deepEqual(advance.applyLevelUp(player, [0, 0, 0]), { championReset: true });
  assert.equal(player.attrs[0], str + 6);
  assert.equal(player.maxHp, Math.trunc((str + 6 + player.attrs[5]) / 2));
  assert.equal(player.hp, 5);
  assert.deepEqual([player.levelXp, player.levelUpPending], [0, false]);
  assert.ok(player.attrMarks.every((m) => !m));
});

test('an experience rune alone still levels, offering every attribute', () => {
  const player = make(0);
  player.levelXp = 10;
  assert.equal(advance.gainSkillExp(player, 0).levelUp, true);
  assert.equal(advance.levelUpChoices(player).length, 8);
});
