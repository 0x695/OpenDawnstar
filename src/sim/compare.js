// Item comparison and sorting for the pack (Phase 2 extra, off with Original on).
// Pure: no DOM or storage. `items` is itemsin.json, `player.inventory` the pack.
// The data has no weight column, so the deltas are power (weapon or armor value
// including the item's bonus byte), buy price and sell price.

import { CATEGORY, categoryOf, equipSlotOf, isEquippable, itemName, buyPrice, sellPrice } from './inventory.js';

export const SORT_MODES = Object.freeze(['name', 'type', 'value']);

const power = (items, { id, byte }) => items.tier[id - 1] + (byte || 0);

export function powerLabel(items, id) {
  const c = categoryOf(items, id);
  if (c <= CATEGORY.SHORT_BLADE) return 'Weapon';
  if (c <= CATEGORY.SHIELD) return 'Armor';
  return null;
}

// The worn entry in the same equipment slot as `slot`, or null (also null when
// the entry itself is the worn one).
export function equippedRival(player, slot, items) {
  const entry = player.inventory[slot];
  if (!entry || entry.equipped || !isEquippable(items, entry.id)) return null;
  const where = equipSlotOf(items, entry.id);
  return player.inventory.find((o) => o.equipped && equipSlotOf(items, o.id) === where) ?? null;
}

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

// Returns null, or { rival, name, deltas: {power, buy, sell}, lines }.
export function compareToEquipped(player, slot, items) {
  const entry = player.inventory[slot];
  const rival = entry && equippedRival(player, slot, items);
  if (!rival) return null;
  const label = powerLabel(items, entry.id);
  const deltas = {
    power: power(items, entry) - power(items, rival),
    buy: buyPrice(items, entry.id) - buyPrice(items, rival.id),
    sell: sellPrice(items, entry.id) - sellPrice(items, rival.id),
  };
  return {
    rival, name: itemName(items, rival.id), deltas,
    lines: [
      `vs worn ${itemName(items, rival.id)}:`,
      `${label} ${signed(deltas.power)}`,
      `Value ${signed(deltas.buy)}, sells ${signed(deltas.sell)}`,
    ],
  };
}

// Returns slot indexes in the new order (stable). The pack itself is not
// reordered by this; callers may use order() to reorder it.
export function sortedSlots(player, items, mode) {
  const rows = player.inventory.map((e, slot) => ({
    slot,
    name: itemName(items, e.id),
    type: categoryOf(items, e.id),
    value: buyPrice(items, e.id),
  }));
  const byName = (a, b) => a.name.localeCompare(b.name);
  const cmp = {
    name: byName,
    type: (a, b) => a.type - b.type || byName(a, b),
    value: (a, b) => b.value - a.value || byName(a, b),
  }[mode] ?? (() => 0);
  return rows.sort((a, b) => cmp(a, b) || a.slot - b.slot).map((r) => r.slot);
}

// Reorders player.inventory in place. Entries are moved, not copied.
export function sortPack(player, items, mode) {
  const order = sortedSlots(player, items, mode);
  const old = player.inventory.slice();
  order.forEach((from, i) => { player.inventory[i] = old[from]; });
  return order;
}
