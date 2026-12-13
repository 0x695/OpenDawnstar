import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as shop from '../src/sim/shop.js';
import { addItem, equipItem } from '../src/sim/inventory.js';
import { createWorld } from '../src/sim/world.js';
import { readData } from './helpers.js';

const items = readData('itemsin.json');
const lines = readData('npcstrings.json')[0];
const world = createWorld({ geom: readData('geomin.json') });
const [weapons, , , jakar] = world.level(1).npcs;

const makePlayer = (gold = 100) => ({ gold, inventory: [] });

test('the peddlers and Jakar stock what the original did', () => {
  assert.deepEqual(jakar.wares, [87, 88, 89, 90, 91, 93, 94, 95, 96]);
  assert.deepEqual(shop.shopStock(weapons.wares, items)[0], { id: 1, name: 'Hatchet', price: 20 });
});

test('buying takes gold, does not equip, and refuses without charging', () => {
  const player = makePlayer();
  const ok = shop.buy(player, weapons.wares, 1, items, lines);
  assert.deepEqual([player.gold, ok.bought.equipped, ok.message], [80, false, lines[2]]);
  assert.equal(shop.buy(player, weapons.wares, 4, items, lines).message, lines[1]);
  assert.equal(shop.buy(player, weapons.wares, 6, items, lines).reason, 'notSold');
  while (addItem(player, 1));
  assert.equal(shop.buy(player, weapons.wares, 1, items, lines).reason, 'full');
  assert.equal(player.gold, 80);
});

test('selling pays the sell price; worn items ask first; gifts are refused', () => {
  const player = makePlayer(0);
  addItem(player, 1);
  addItem(player, 52);
  equipItem(player, 0, items);
  assert.deepEqual(shop.sellList(player, items).map((e) => e.label), ['E:Hatchet (7)', 'Winter Shawl (35)']);
  assert.equal(shop.sell(player, 0, items).reason, 'confirm');
  assert.equal(shop.sell(player, 1, items).reason, 'gift');
  assert.equal(shop.sell(player, 0, items, { confirmed: true }).price, 7);
  assert.deepEqual([player.gold, player.inventory.map((e) => e.id)], [7, [52]]);
  assert.equal(shop.sell(player, 5, items).reason, 'noItem');
});
