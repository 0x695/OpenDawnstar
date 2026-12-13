// Loot during play: the drop table roll, what monsters leave behind, picking
// bags up and opening chests. There is no gold in any of them.
// See docs/spec/character.md, section 6. Chest contents and where the chests
// and monsters start are decided by levelGen.js.
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
// Bags live in level.bags; bagAt and addToBag are in inventory.js.

import { addItem, addToBag, bagAt, countGift, hasSpace, itemName } from './inventory.js';
import { MESSAGES, namedMessage, ALWAYS } from './messages.js';
import {
  LOOT_COLUMNS, LOOT_TOP_COLUMN, SCROLL_COLUMN, SCROLL_ITEM_ID, SCROLL_SPELL_COLUMN, TIER_BY_LEVEL,
} from './tables.js';
import { CAMP_LEVEL } from './world.js';

export const NO_DROP_TYPE = 42;

export const tierOf = (level) => (level === CAMP_LEVEL ? 1 : TIER_BY_LEVEL[level - 2]);

// grid: droppeditemsin.json "grid". The best of `rolls` percentile rolls picks
// the column, the tier plus a d10 the row. Returns { id, byte }.
export function rollLoot(grid, tier, rolls, roll) {
  let best = roll(100);
  for (let i = 1; i < rolls; i++) best = Math.max(best, roll(100));
  const column = LOOT_COLUMNS.find((c) => best <= c.limit)?.column ?? LOOT_TOP_COLUMN;
  const row = Math.min(Math.max(roll(10) + tier - 2, 0), grid.length - 1);
  const id = grid[row][column];
  const scroll = column === SCROLL_COLUMN && id === SCROLL_ITEM_ID;
  return { id, byte: scroll ? grid[row][SCROLL_SPELL_COLUMN] : 0 };
}

// Call once when a monster dies, on the level it died on. Returns the entry
// now lying in a bag on its tile, or null.
export function monsterDrop(world, levelId, monster, roll) {
  if (monster.type === NO_DROP_TYPE) return null;
  const { stats } = world.data.monsters[monster.type - 1];
  if (roll(100) > stats[15]) return null;
  const loot = rollLoot(world.data.drops.grid, tierOf(levelId), stats[16], roll);
  return addToBag(world.level(levelId), monster.x, monster.y, loot, false);
}

// Call after a forward, back or strafe step onto pos (not after a turn). Takes
// all that fits from the bag there; the rest stays.
// Returns { picked: [entries], left, message } with message null if nothing
// was taken.
export function pickUpBag(world, player, pos) {
  const level = world.level(pos.level);
  const bag = bagAt(level, pos.x, pos.y);
  const picked = [];
  if (!bag) return { picked, left: 0, message: null };
  const { items } = world.data;
  while (bag.items.length && hasSpace(player)) {
    const found = bag.items.shift();
    picked.push(addItem(player, found.id, found.byte, found.uid));
    if (!(found.fromPlayer ?? bag.fromPlayer)) countGift(player, found.id, items);
  }
  const left = bag.items.length;
  if (!left) level.bags.splice(level.bags.indexOf(bag), 1);
  let message = null;
  if (picked.length > 1) message = MESSAGES.severalItems;
  else if (picked.length) message = namedMessage(itemName(items, picked[0].id), ALWAYS);
  return { picked, left, message };
}

// Opens a chest of world.level(levelId). With a full pack its item becomes a
// floor bag on the same tile. Returns null if already open, else
// { found: entry | null, message }.
export function openChest(world, player, levelId, chest) {
  if (chest.opened) return null;
  chest.opened = true;
  const { items } = world.data;
  const id = chest.itemIndex + 1;
  const found = addItem(player, id, chest.spellId);
  if (!found) {
    addToBag(world.level(levelId), chest.x, chest.y, { id, byte: chest.spellId }, false);
    return { found: null, message: MESSAGES.inventoryFull };
  }
  countGift(player, id, items);
  return { found, message: namedMessage(itemName(items, id), ALWAYS) };
}
