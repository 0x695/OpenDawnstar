import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as combat from '../src/sim/combat.js';

const script = (...values) => () => {
  assert.ok(values.length, 'unexpected roll');
  return values.shift();
};

function makePlayer(extra = {}) {
  return {
    hp: 50, maxHp: 50, fatigue: 100, ailments: 0,
    skills: Array.from({ length: 14 }, () => ({ rank: 5, bonus: 40 })),
    equipped: [{ type: 3, value: 30 }, { type: 5, value: 20 }, null, null, null, null],
    effects: {},
    ...extra,
  };
}
// [2] cap 3, [3] 50, [4] 5, [5] 30, [6] 30, [7] 25, [8] 5, [11] ailment, [14] HP 80
const row = [1, 1, 3, 50, 5, 30, 30, 25, 5, 0, 0, 2, 0, 0, 80, 0, 0];

test('rollOutcome covers all four results', () => {
  assert.equal(combat.rollOutcome(50, 50, script(60, 40)), 3);
  assert.equal(combat.rollOutcome(50, 50, script(40, 60)), 0);
  assert.equal(combat.rollOutcome(50, 50, script(10, 20)), 2);
  assert.equal(combat.rollOutcome(50, 50, script(90, 80)), 1);
});

test('critical hit doubles damage, scales by monster HP, trains and tires', () => {
  const player = makePlayer();
  const monster = { type: 1, hp: 80 };
  const result = combat.playerAttack(player, monster, row, script(100, 1));
  assert.deepEqual(result, { outcome: 3, damage: 44, skillGain: 8 }); // (60 - 5) * 80%
  assert.equal(monster.hp, 36);
  assert.equal(player.fatigue, 93);
});

test('a miss costs nothing; Grievous Harm only bites on hits', () => {
  const player = makePlayer({ ailments: 1 << 5 });
  combat.playerAttack(player, { hp: 80 }, row, script(1, 100));
  assert.deepEqual([player.fatigue, player.hp], [100, 50]);
  combat.playerAttack(player, { hp: 80 }, row, script(100, 1));
  assert.deepEqual([player.fatigue, player.hp], [93, 49]);
});

test('weapon and armour values include buffs', () => {
  const player = makePlayer({ increaseHarm: true, increaseArmor: true, effects: { 1: 5, 2: 5 } });
  assert.equal(combat.weaponDamage(player), 30 + 15 + 25);
  assert.equal(combat.armorValue(player), 8 + 15 + 15);
});

test('monster critical damages, trains nothing and may inflict', () => {
  const player = makePlayer();
  const result = combat.monsterAttack(player, row, script(1, 100, 30));
  assert.equal(result.outcome, 3);
  assert.equal(result.damage, 11); // (30 - 8) * 50 / 100
  assert.equal(player.hp, 39);
  assert.equal(result.skillGain, null);
  assert.equal(result.ailment, 2);
  assert.equal(result.spawnMonsters, 3);
  assert.equal(player.ailments, 2);
});

test('a blow through a successful player roll trains the armour skill', () => {
  const result = combat.monsterAttack(makePlayer(), row, script(20, 10));
  assert.equal(result.outcome, 2);
  assert.equal(result.skillGain, 5);
  assert.equal(combat.monsterAttack(makePlayer({ equipped: [null, null, null, null, null, null] }), row, script(20, 10)).skillGain, null);
  assert.equal(combat.monsterAttack(makePlayer(), row, script(100, 1)).damage, 0);
});

test('timed ailments, kill heal and cooldown', () => {
  const player = makePlayer({ hp: 10 });
  combat.inflictAilment(player, 4);
  assert.equal(player.trollThirstMs, 30000);
  combat.healOnKill(player);
  assert.equal(player.hp, 25);
  assert.equal(combat.attackReady(499), false);
  assert.equal(combat.attackReady(500), true);
});

test('the melee roll uses the attack skill, not the weapon damage', () => {
  const player = makePlayer();
  assert.equal(combat.attackSkill(player), 5);
  assert.equal(combat.attackSkill(makePlayer({ equipped: [null, null, null, null, null, null] })), 0);
});
