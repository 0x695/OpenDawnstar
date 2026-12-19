import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fatigue from '../src/sim/fatigue.js';

const make = (extra) => ({ fatigue: 10, maxFatigue: 100, endurance: 45, ailments: 0, ...extra });

test('costs triple under Frost Limbs and floor at zero', () => {
  const player = make({ ailments: 1 });
  fatigue.spendStep(player);
  assert.equal(player.fatigue, 7);
  fatigue.spendMelee(player);
  assert.equal(player.fatigue, 0);
  assert.equal(fatigue.canMove(player), false);
});

test('regenerates floor(END/8) per idle tick, capped', () => {
  const player = make();
  fatigue.regenFatigue(player, 250, true);
  assert.equal(player.fatigue, 10);
  fatigue.regenFatigue(player, 250);
  assert.equal(player.fatigue, 15);
  fatigue.regenFatigue(player, 60000);
  assert.equal(player.fatigue, 100);
});
