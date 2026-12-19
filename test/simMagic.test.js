import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as magic from '../src/sim/magic.js';
import { readData } from './helpers.js';

const spells = readData('spellsin.json');
const items = readData('itemsin.json');

const script = (...values) => () => {
  assert.ok(values.length, 'unexpected roll');
  return values.shift();
};
// The pair of roll(100) values giving each outcome at middling chances.
const OUTCOME = { 0: [1, 100], 1: [100, 99], 2: [99, 100], 3: [100, 1] };

function makePlayer(extra = {}) {
  return {
    hp: 20, maxHp: 100, magicka: 100, maxMagicka: 100, fatigue: 100, maxFatigue: 150,
    level: 1, levelXp: 0, levelUpPending: false, ailments: 0,
    attrBonus: new Array(8).fill(0), attrMarks: new Array(8).fill(false),
    spellDurations: new Array(25).fill(0), combatStarted: false,
    skillPairs: Array.from({ length: 14 }, () => [5, 40, 0]),
    knownSpellIds: [], readiedSpell: null,
    inventory: [{ id: 1, equipped: true, uid: 7, byte: 0 }],
    ...extra,
  };
}
// cap 3, hit 50, ..., [7] 5, [8] armour 5, [9] 30, [10] 2, [14] HP 80
const row = [1, 1, 3, 50, 5, 30, 30, 5, 5, 30, 2, 0, 0, 20, 80, 30, 1];
const makeMonster = () => ({ type: 1, hp: 80 });
const cast = (player, id, outcome, extra = {}) =>
  magic.castSpell(player, id, { spells, items, row, ...extra }, script(...OUTCOME[outcome]));

test('the cost and experience follow the outcome; the effect always applies', () => {
  [[0, 36, 0, 30], [1, 18, 0, 30], [2, 12, 1, 30], [3, 12, 1, 60]].forEach(([outcome, spent, xp, heals]) => {
    const player = makePlayer({ hp: 1 });
    const result = cast(player, 21, outcome);
    assert.equal(result.outcome, outcome);
    assert.equal(100 - player.magicka, spent);
    assert.equal(player.skillPairs[10][2], xp);
    assert.equal(player.fatigue, 95);
    assert.equal(player.hp, 1 + (heals / 30) * 11); // 6 + Restoration 5
  });
});

test('refusals spend nothing and roll nothing', () => {
  const player = makePlayer({ magicka: 7 });
  const ctx = { spells, items };
  assert.deepEqual(magic.castSpell(player, null, ctx, script()), { cast: false, reason: 'noSpell' });
  assert.deepEqual(magic.castSpell(player, 11, ctx, script()), { cast: false, reason: 'noMagicka' });
  player.magicka = 50;
  assert.deepEqual(magic.castSpell(player, 11, ctx, script()), { cast: false, reason: 'noMonster' });
  assert.deepEqual([player.magicka, player.fatigue], [50, 100]);
});

test('every spell casts at every outcome', () => {
  for (let id = 1; id <= 25; id++) {
    for (let outcome = 0; outcome < 4; outcome++) {
      const player = makePlayer();
      const rolls = [...OUTCOME[outcome], ...OUTCOME[2]]; // Doom Hammer swings too
      const result = magic.castSpell(
        player, id, { spells, items, row, monster: makeMonster() }, script(...rolls));
      assert.equal(result.cast, true, `spell ${id}`);
    }
  }
});

test('Frost Limbs and Grievous Harm make casting cost more', () => {
  const player = makePlayer({ ailments: 1 | (1 << 5) });
  cast(player, 22, 2);
  assert.deepEqual([player.fatigue, player.hp], [85, 18]);
});

test('Damage is saved to the monster and can kill', () => {
  const monster = makeMonster();
  const result = cast(makePlayer(), 11, 2, { monster });
  assert.equal(result.damage, 20); // (30 - 5) * 80%
  assert.equal(monster.hp, 60);
  const weak = { type: 1, hp: 3 };
  assert.equal(cast(makePlayer(), 11, 2, { monster: weak }).killed, true);
});

test('unsaved monster damage and marks are lost; restores still apply', () => {
  for (const id of [7, 8, 9, 10, 16, 18, 19, 20]) {
    const monster = { type: 6, hp: 80 };
    cast(makePlayer(), id, 3, { monster });
    assert.deepEqual(monster, { type: 6, hp: 80 }, `spell ${id}`);
  }
  const player = makePlayer({ fatigue: 50, magicka: 40 });
  const result = cast(player, 8, 2, { monster: makeMonster() });
  assert.equal(result.unsavedDamage, 22);
  assert.deepEqual([player.fatigue, player.hp, player.magicka], [50, 25, 32]);
});

test('self buffs, flags and the spells that do nothing', () => {
  const player = makePlayer();
  cast(player, 1, 3);
  cast(player, 23, 0);
  cast(player, 24, 2);
  cast(player, 17, 3);
  cast(player, 22, 3);
  const d = player.spellDurations;
  assert.deepEqual([d[0], d[22], d[23], d[16], d[21]], [60, -2, -4, 0, 0]);
});

test('Harm Armor marks the monster and reads as a signed byte', () => {
  const monster = makeMonster();
  cast(makePlayer(), 13, 2, { monster });
  assert.equal(monster.marks.harmArmor, 15);
  const skilled = makePlayer();
  skilled.skillPairs[4] = [60, 40, 0];
  cast(skilled, 13, 3, { monster });
  assert.equal(monster.marks.harmArmor, 140 - 256);
});

test('Daedric Weapon equips the blade, unless the pack is full', () => {
  const player = makePlayer();
  assert.equal(cast(player, 6, 2).conjured, true);
  assert.equal(player.spellDurations[5], 60);
  assert.deepEqual(player.inventory, [
    { id: 1, equipped: false, uid: 7, byte: 0 },
    { id: 101, equipped: true, uid: 8, byte: 0 },
  ]);

  const full = makePlayer({
    inventory: Array.from({ length: 24 }, (_, i) => ({ id: 87, equipped: false, uid: i, byte: 0 })),
  });
  assert.equal(cast(full, 6, 2).conjured, false);
  assert.equal(full.spellDurations[5], 0);
  assert.equal(full.inventory.length, 24);
  assert.equal(full.magicka, 94);
});

test('Doom Hammer swings at once, costs melee fatigue and starts combat', () => {
  const player = makePlayer();
  const monster = makeMonster();
  const result = magic.castSpell(
    player, 14, { spells, items, row, monster }, script(...OUTCOME[2], ...OUTCOME[2]));
  assert.equal(result.attack.outcome, 2);
  assert.equal(monster.hp, 76); // weapon 5 + 5, armour 5, floor of 4 -> 5 * 80%
  assert.equal(player.fatigue, 100 - 7 - 5);
  assert.equal(player.spellDurations[13], 0);
  assert.equal(player.combatStarted, true);
});

test('Remove Ailment cures twice on a critical', () => {
  const player = makePlayer({ ailments: 0b111 });
  const result = magic.castSpell(player, 25, { spells }, script(...OUTCOME[3], 1, 1));
  assert.deepEqual(result.cured, [1, 2]);
  assert.equal(player.ailments, 0b100);
});

test('a skill rank gained by the cast counts for its effect', () => {
  const player = makePlayer({ hp: 1 });
  player.skillPairs[10] = [5, 40, 10];
  const result = cast(player, 21, 2);
  assert.equal(result.skillUps, 1);
  assert.equal(player.hp, 13);
});

test('learning needs an unknown spell and some rank in its skill', () => {
  const scroll = (byte) => ({ id: 86, equipped: false, uid: byte, byte });
  const player = makePlayer({ knownSpellIds: [21], inventory: [scroll(11), scroll(21), scroll(1)] });
  player.skillPairs[1] = [0, 40, 0];
  assert.equal(magic.canLearn(player, 1, items, spells), false);
  assert.equal(magic.learn(player, 2, items, spells), null);
  assert.equal(magic.learn(player, 0, items, spells), 11);
  assert.deepEqual(player.knownSpellIds, [11, 21]);
  assert.equal(player.inventory.length, 2);
  assert.equal(player.readiedSpell, null);
});

test('cycling goes through known spells in id order with wrap', () => {
  const player = makePlayer({ knownSpellIds: [21, 1, 11] });
  assert.deepEqual([1, 2, 3, 4].map(() => magic.cycleSpell(player)), [1, 11, 21, 1]);
  assert.equal(magic.readySpell(player, 2), false);
  assert.equal(magic.readySpell(player, 21), true);
  assert.equal(player.readiedSpell, 21);
  assert.equal(magic.cycleSpell(makePlayer()), null);
});
