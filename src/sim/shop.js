// Buying from and selling to the three peddlers and Jakar.
// See docs/spec/character.md, section 7. Stock is the `wares` list of the
// camp NPC (world.js) and never runs out; purchases are not equipped.
// Pure: no DOM, storage, timers or Math.random.
// lines: the NPC's npcstrings.json group, [greeting, too little gold, thanks].

import {
  CATEGORY, addItem, buyPrice, categoryOf, itemName, removeItem, sellPrice,
} from './inventory.js';

export const SHOP_MESSAGES = Object.freeze({
  full: 'Sorry, but your pack is too full.',
  gift: 'Sorry, you may not sell a gift item.  It should be given to one of the champions.',
  nothing: 'You have nothing to give me!',
});

export function shopStock(wares, items) {
  return wares.map((id) => ({ id, name: itemName(items, id), price: buyPrice(items, id) }));
}

// Returns { bought: entry | null, price, reason, message }.
// reason: null, 'notSold', 'gold' or 'full'.
export function buy(player, wares, id, items, lines = []) {
  const refuse = (reason, message, price = 0) => ({ bought: null, price, reason, message });
  if (!wares.includes(id)) return refuse('notSold', null);
  const price = buyPrice(items, id);
  if (price > player.gold) return refuse('gold', lines[1] ?? null, price);
  const bought = addItem(player, id);
  if (!bought) return refuse('full', SHOP_MESSAGES.full, price);
  player.gold -= price;
  return { bought, price, reason: null, message: lines[2] ?? null };
}

// What the "Sell What?" list shows: the whole pack, gifts included. An empty
// list gets SHOP_MESSAGES.nothing.
export function sellList(player, items) {
  return player.inventory.map(({ id, equipped }, slot) => {
    const name = itemName(items, id);
    const price = sellPrice(items, id);
    return { slot, id, name, price, equipped, label: `${equipped ? 'E:' : ''}${name} (${price})` };
  });
}

// Returns { sold: entry | null, price, reason, message }.
// reason: null, 'noItem', 'confirm' (worn: ask, then call again with
// confirmed) or 'gift'.
export function sell(player, slot, items, { confirmed = false } = {}) {
  const entry = player.inventory[slot];
  const refuse = (reason, message, price = 0) => ({ sold: null, price, reason, message });
  if (!entry) return refuse('noItem', null);
  const price = sellPrice(items, entry.id);
  if (entry.equipped && !confirmed) {
    return refuse('confirm', `You may sell ${itemName(items, entry.id)} for ${price}. Confirm?`, price);
  }
  if (categoryOf(items, entry.id) === CATEGORY.GIFT) return refuse('gift', SHOP_MESSAGES.gift);
  player.gold += price;
  return { sold: removeItem(player, slot), price, reason: null, message: `For that you can have ${price} gold.` };
}
