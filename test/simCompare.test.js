import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareToEquipped, sortPack, sortedSlots } from '../src/sim/compare.js';
import { readData } from './helpers.js';

const items = readData('itemsin.json');
const mk = (id, equipped = false, byte = 0) => ({ id, equipped, byte, uid: id });

test('compares with the worn item of the same slot', () => {
  const player = { inventory: [mk(1, true), mk(3), mk(22)] };
  const c = compareToEquipped(player, 1, items);
  assert.equal(c.deltas.power, items.tier[2] - items.tier[0]);
  assert.equal(c.deltas.buy, items.value[2] - items.value[0]);
  assert.equal(compareToEquipped(player, 0, items), null); // worn itself
  assert.equal(compareToEquipped(player, 2, items), null); // nothing worn in that slot
});

test('sorts by name, type and value', () => {
  const player = { inventory: [mk(3), mk(1), mk(22), mk(2)] };
  const names = (mode) => sortedSlots(player, items, mode).map((s) => items.names[player.inventory[s].id - 1]);
  assert.deepEqual(names('name'), ['Battle Axe', 'Hatchet', 'Ice Axe', 'Worn Cuirass']);
  assert.equal(names('type')[3], 'Worn Cuirass');
  assert.deepEqual(names('value'), ['Battle Axe', 'Ice Axe', 'Worn Cuirass', 'Hatchet'].sort((a, b) =>
    items.value[items.names.indexOf(b)] - items.value[items.names.indexOf(a)]));
  sortPack(player, items, 'name');
  assert.deepEqual(player.inventory.map((e) => e.id), [3, 1, 2, 22]);
});
