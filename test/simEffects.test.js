import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fx from '../src/sim/effects.js';

const script = (...values) => () => {
  assert.ok(values.length, 'unexpected roll');
  return values.shift();
};

function makePlayer(extra = {}) {
  return {
    hp: 50, maxHp: 100, magicka: 0, maxMagicka: 30, fatigue: 100, maxFatigue: 150,
    ailments: 0, spellDurations: new Array(25).fill(0), combatStarted: false,
    attrBonus: new Array(8).fill(0), inventory: [],
    skillPairs: Array.from({ length: 14 }, () => [5, 40, 0]),
    ...extra,
  };
}

test('-1 is active, -2 waits for combat, -4 never counts', () => {
  const player = makePlayer();
  player.spellDurations.splice(0, 4, -1, -2, -4, 3);
  assert.deepEqual(fx.activeEffects(player), { 1: -1, 4: 3 });
  fx.noteAttack(player);
  assert.deepEqual(fx.activeEffects(player), { 1: -1, 2: -2, 4: 3 });
});

test('timers count down; Daedric expiry removes only the equipped blade', () => {
  const player = makePlayer({
    inventory: [
      { id: 101, equipped: false, uid: 1, byte: 0 },
      { id: 101, equipped: true, uid: 2, byte: 0 },
    ],
  });
  player.spellDurations[5] = 2;
  player.spellDurations[9] = -2;
  assert.deepEqual(fx.tickSecond(player), { expired: [], daedricRemoved: false });
  assert.deepEqual(fx.tickSecond(player), { expired: [6], daedricRemoved: true });
  assert.deepEqual(player.inventory.map((e) => e.uid), [1]);
  assert.equal(player.spellDurations[9], -2);
  assert.deepEqual(fx.tickSecond(player), { expired: [], daedricRemoved: false });
});

test('Troll Thirst drains and Glacier Curse backfires', () => {
  const thirsty = makePlayer({ ailments: 1 << 3 });
  fx.tickSecond(thirsty);
  assert.equal(thirsty.hp, 48);
  assert.equal(fx.isThirsting(thirsty), true);

  const cursed = makePlayer({ ailments: 1 << 4, magicka: 24 });
  fx.tickSecond(cursed);
  assert.deepEqual([cursed.magicka, cursed.hp], [27, 50]);
  fx.tickSecond(cursed);
  assert.deepEqual([cursed.magicka, cursed.hp], [0, 47]);
  assert.equal(cursed.ailments, 1 << 4);
});

test('infliction, on-kill heal and Grievous Harm', () => {
  const player = makePlayer();
  assert.equal(fx.inflictAilment(player, fx.AILMENT.SNOW_MIRAGE), 3);
  assert.equal(fx.inflictAilment(player, fx.AILMENT.BLIND), 0);
  assert.equal(fx.isBlind(player), true);
  fx.healOnKill(player);
  assert.equal(player.hp, 50);
  fx.inflictAilment(player, fx.AILMENT.TROLL_THIRST);
  fx.healOnKill(player);
  assert.equal(player.hp, 80);
  assert.equal(fx.grievousHarm(player), 0);
  fx.inflictAilment(player, fx.AILMENT.GRIEVOUS_HARM);
  assert.equal(fx.grievousHarm(player), 2);
  assert.equal(player.hp, 78);
});

test('curing takes one at random, rolling only when there is a choice', () => {
  const player = makePlayer({ ailments: (1 << 2) | (1 << 6) });
  assert.equal(fx.cureRandomAilment(player, script(2)), 7);
  assert.equal(fx.cureRandomAilment(player, script()), 3);
  assert.equal(fx.cureRandomAilment(player, script()), null);
  player.ailments = 255;
  fx.cureAllAilments(player);
  assert.equal(player.ailments, 0);
});

test('Raise Attribute lifts what HP, magicka and fatigue read, once in combat', () => {
  const player = makePlayer({ hp: 0, fatigue: 148 });
  player.spellDurations[22] = -2;
  assert.equal(fx.effectiveHp(player), 0);
  fx.noteAttack(player);
  assert.equal(fx.effectiveHp(player), 5);
  assert.equal(fx.effectiveMagicka(player), 5);
  assert.equal(fx.effectiveFatigue(player), 150);
});

test('skill value: Deft Security, tiredness and StarFrost', () => {
  const player = makePlayer({ fatigue: 6, starFrost: true });
  player.spellDurations[2] = 10;
  assert.equal(fx.playerSkillValue(player, 11), 5 + 5 - 1 + 4);
});

test('death clears everything', () => {
  const player = makePlayer({
    ailments: 9, combatStarted: true, increaseHarm: true, increaseArmor: true,
    safeCamp: true, starFrost: true,
  });
  player.spellDurations[0] = -1;
  fx.clearEffectsOnDeath(player);
  assert.equal(player.ailments, 0);
  assert.deepEqual(fx.activeEffects(player), {});
  assert.ok(!player.combatStarted && !player.increaseHarm && !player.starFrost && !player.safeCamp);
});

test('Troll Thirst and Glacier Curse wear off after 30 seconds', () => {
  const player = makePlayer({ hp: 100, ailments: (1 << 3) | (1 << 4), trollThirstMs: 3000, glacierCurseMs: 2000 });
  for (let i = 0; i < 3; i++) fx.tickSecond(player);
  assert.equal(player.ailments & (1 << 4), 0, 'curse gone');
  assert.notEqual(player.ailments & (1 << 3), 0, 'thirst still on');
  for (let i = 0; i < 2; i++) fx.tickSecond(player);
  assert.equal(player.ailments, 0);
  // A save without timers starts the count at 30 s.
  const old = makePlayer({ ailments: 1 << 3 });
  for (let i = 0; i < 30; i++) fx.tickSecond(old);
  assert.notEqual(old.ailments, 0);
  fx.tickSecond(old);
  assert.equal(old.ailments, 0);
});
