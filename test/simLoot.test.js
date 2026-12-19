import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as loot from '../src/sim/loot.js';
import { addItem, dropItem } from '../src/sim/inventory.js';
import { MESSAGES } from '../src/sim/messages.js';
import { createWorld } from '../src/sim/world.js';
import { readData } from './helpers.js';

const monsterFile = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsterFile.names.map((name, i) => ({ name, stats: monsterFile.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
};
const { grid } = data.drops;

const script = (...values) => () => {
  assert.ok(values.length, 'unexpected roll');
  return values.shift();
};
const makePlayer = () => ({ inventory: [], giftPoints: 0 });

test('the best percentile roll picks the column, tier and d10 the row', () => {
  assert.deepEqual(loot.rollLoot(grid, 1, 1, script(64, 1)), { id: 87, byte: 0 });
  assert.deepEqual(loot.rollLoot(grid, 1, 0, script(65, 2)), { id: 86, byte: grid[1][2] });
  assert.equal(loot.rollLoot(grid, 3, 2, script(10, 90, 1)).id, grid[2][3]);
  assert.equal(loot.rollLoot(grid, 36, 3, script(91, 1, 1, 10)).id, grid[42][4]);
});

test('a monster drops into a bag, by its chance; the last boss never', () => {
  const world = createWorld(data);
  const monster = { type: 1, x: 5, y: 6 };
  assert.equal(loot.monsterDrop(world, 2, monster, script(41)), null); // 40%
  const entry = loot.monsterDrop(world, 2, monster, script(40, 1, 1));
  assert.equal(entry.id, grid[0][0]);
  assert.deepEqual(world.level(2).bags.map((b) => [b.x, b.y, b.fromPlayer]), [[5, 6, false]]);
  assert.equal(loot.monsterDrop(world, 2, { type: 42, x: 0, y: 0 }, script()), null);
});

test('stepping on a bag takes what fits, and only found gifts give points', () => {
  const world = createWorld(data);
  const player = makePlayer();
  const pos = { level: 1, x: 9, y: 9 };
  addItem(player, 52);
  dropItem(player, 0, world.level(1), pos);
  assert.equal(loot.pickUpBag(world, player, pos).picked.length, 1);
  assert.equal(player.giftPoints, 0);
  assert.equal(world.level(1).bags.length, 0);

  dropItem(player, 0, world.level(1), pos);
  world.level(1).bags[0].items.push({ id: 65, equipped: false, uid: 0, byte: 0, fromPlayer: false });
  for (let i = 0; i < 23; i++) addItem(player, 1);
  const first = loot.pickUpBag(world, player, pos);
  assert.deepEqual([first.picked.map((e) => e.id), first.left, player.giftPoints], [[52], 1, 0]);
  assert.deepEqual(first.message.lines, ['Winter Shawl', '']);
  assert.equal(loot.pickUpBag(world, player, pos).message, null);
  player.inventory.length = 20;
  loot.pickUpBag(world, player, pos);
  assert.equal(player.giftPoints, 3);
});

test('a chest gives its one item, or becomes a bag if the pack is full', () => {
  const world = createWorld(data);
  const [gift, second] = world.level(2).chests;
  const player = makePlayer();
  const opened = loot.openChest(world, player, 2, gift);
  assert.equal(opened.found.id, gift.itemIndex + 1);
  assert.equal(player.giftPoints, 1);
  assert.equal(gift.opened, true);
  assert.equal(loot.openChest(world, player, 2, gift), null);

  while (addItem(player, 1));
  const full = loot.openChest(world, player, 2, second);
  assert.equal(full.message, MESSAGES.inventoryFull);
  const [bag] = world.level(2).bags;
  assert.deepEqual([bag.x, bag.y, bag.items[0].id], [second.x, second.y, second.itemIndex + 1]);
});

test('a scroll from a chest keeps its spell', () => {
  const world = createWorld(data);
  const player = makePlayer();
  const scroll = world.level(21).chests.find((c) => c.itemIndex === 85);
  assert.equal(loot.openChest(world, player, 21, scroll).found.byte, scroll.spellId);
});
