// The pack and what is worn: 24 slots, equip, drop, use, learn, the gifts'
// points, dropped bags, starting gear, death and the StarFrost.
// See docs/spec/character.md, section 5, and docs/spec/state.md.
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
//
// player.inventory = [ { id, equipped, uid, byte } ], id 1-based. `slot` in
// this module is the index into that array; removing an entry moves the later
// ones up. `items` is itemsin.json.

import { armorValue as combatArmor, skillValue, weaponDamage as combatDamage } from './combat.js';
import { RETURN_POINT } from './world.js';

export const MAX_SLOTS = 24;
export const EQUIP_SLOTS = 6; // weapon, armour, boots, gloves, helm, shield

export const CATEGORY = Object.freeze({
  AXE: 1, BLUNT: 2, LONG_BLADE: 3, SHORT_BLADE: 4, HEAVY_ARMOR: 5, LIGHT_ARMOR: 6, BOOTS: 7,
  GLOVES: 8, HELM: 9, SHIELD: 10, GIFT: 11, SCROLL: 12, USABLE: 13, STARFROST: 14, DAEDRIC: 15,
});

export const ITEM = Object.freeze({
  SCROLL: 86, WARP_RUNE: 87, AILMENT_OINTMENT: 88, HEALING_BALM: 89, MAGICKA_POTION: 90,
  STAMINA_POTION: 91, EXPERIENCE_RUNE: 92, RECOVERY_POTION: 93, BLIZZARD_RUNE: 94,
  GUARDIAN_RUNE: 95, CAMP_WARD: 96, WINTERS_CHILL: 97, WINTERS_FURY: 98, ETERNAL_ICE: 99,
  STARFROST: 100, DAEDRIC_WEAPON: 101,
});

// Strongest monster each killing rune affects (stats [4] and [10]).
const KILL_LIMITS = { [ITEM.WINTERS_CHILL]: 13, [ITEM.WINTERS_FURY]: 22, [ITEM.ETERNAL_ICE]: 29 };

// By class index, in charin.json order.
export const STARTING_GEAR = [[1, 27], [7, 27], [7, 22], [17, 27], [12, 22], [17, 27], [12, 22]];

export const categoryOf = (items, id) => items.typeGroup[id - 1];
export const categoryName = (items, id) => items.categories[categoryOf(items, id) - 1];
export const itemName = (items, id) => items.names[id - 1];
export const buyPrice = (items, id) => items.value[id - 1];
export const sellPrice = (items, id) => items.statBonus[id - 1];
export const equipSlotOf = (items, id) => items.effect[id - 1]; // -1: not equippable
export const isEquippable = (items, id) => equipSlotOf(items, id) >= 0;

export const hasSpace = (player) => player.inventory.length < MAX_SLOTS;

// Adds an unequipped entry at the end. Returns it, or null if the pack is full.
// `uid` is kept if it is free in this pack, otherwise a new one is given.
export function addItem(player, id, byte = 0, uid = 0) {
  if (!hasSpace(player)) return null;
  const taken = player.inventory.map((e) => e.uid);
  const entry = {
    id, equipped: false, byte,
    uid: uid > 0 && !taken.includes(uid) ? uid : Math.max(0, ...taken) + 1,
  };
  player.inventory.push(entry);
  return entry;
}

// Returns the removed entry (unequipped), or null.
export function removeItem(player, slot) {
  if (!player.inventory[slot]) return null;
  const [entry] = player.inventory.splice(slot, 1);
  entry.equipped = false;
  return entry;
}

// Removes the first entry of an item, for example a worn out Camp Ward.
export function removeById(player, id) {
  return removeItem(player, player.inventory.findIndex((e) => e.id === id));
}

// Equipping replaces whatever occupies the same equipment slot.
export function equipItem(player, slot, items) {
  const entry = player.inventory[slot];
  if (!entry || entry.equipped || !isEquippable(items, entry.id)) return false;
  const where = equipSlotOf(items, entry.id);
  for (const other of player.inventory) {
    if (other.equipped && equipSlotOf(items, other.id) === where) other.equipped = false;
  }
  entry.equipped = true;
  return true;
}

export function unequipItem(player, slot) {
  const entry = player.inventory[slot];
  if (!entry?.equipped) return false;
  entry.equipped = false;
  return true;
}

// The six worn slots in the shape sim/combat.js wants.
export function equippedGear(player, items) {
  const gear = new Array(EQUIP_SLOTS).fill(null);
  for (const { id, equipped } of player.inventory) {
    if (equipped) gear[equipSlotOf(items, id)] = { type: categoryOf(items, id), value: items.tier[id - 1] };
  }
  return gear;
}

function fighterOf(player, items) {
  const effects = {};
  (player.spellDurations || []).forEach((left, i) => { if (left) effects[i + 1] = left; });
  return {
    fatigue: player.fatigue,
    starFrost: player.starFrost,
    increaseHarm: player.increaseHarm,
    increaseArmor: player.increaseArmor,
    tempArmorBonus: player.tempArmorBonus,
    skills: player.skillPairs.map(([rank, bonus]) => ({ rank, bonus })),
    equipped: equippedGear(player, items),
    effects,
  };
}

// Totals with worn gear, running spells and buffs.
export const weaponDamage = (player, items) => combatDamage(fighterOf(player, items));
export const armorValue = (player, items) => combatArmor(fighterOf(player, items));

// Returns how the pack is listed; `label` marks what is worn.
export function itemList(player, items) {
  return player.inventory.map(({ id, equipped }, slot) => {
    const name = itemName(items, id);
    return { slot, id, name, equipped, label: equipped ? `E: ${name}` : name };
  });
}

export function canLearn(player, slot, items, spells) {
  const entry = player.inventory[slot];
  if (!entry || categoryOf(items, entry.id) !== CATEGORY.SCROLL) return false;
  const spell = spells[entry.byte - 1];
  if (!spell || player.knownSpellIds.includes(entry.byte)) return false;
  return player.skillPairs[spell.h][0] > 0;
}

// Learns the scroll's spell and uses the scroll up. Returns the spell id or null.
export function learnSpell(player, slot, items, spells) {
  if (!canLearn(player, slot, items, spells)) return null;
  const spellId = removeItem(player, slot).byte;
  player.knownSpellIds.push(spellId);
  player.knownSpellIds.sort((a, b) => a - b);
  return spellId;
}

export function canUse(player, slot, items) {
  const entry = player.inventory[slot];
  return Boolean(entry) && categoryOf(items, entry.id) === CATEGORY.USABLE;
}

// The item menu, in the original's order.
export function itemActions(player, slot, items, spells) {
  const entry = player.inventory[slot];
  if (!entry) return [];
  const actions = ['drop'];
  if (isEquippable(items, entry.id)) actions.push(entry.equipped ? 'unequip' : 'equip');
  if (canLearn(player, slot, items, spells)) actions.push('learn');
  if (canUse(player, slot, items)) actions.push('use');
  return actions;
}

// Everything the item screen shows: `lines` is its text, top to bottom.
export function itemDetail(player, slot, items, spells) {
  const entry = player.inventory[slot];
  if (!entry) return null;
  const { id, byte, equipped } = entry;
  const category = categoryOf(items, id);
  const name = itemName(items, id);
  const lines = [name, categoryName(items, id)];
  if (category <= CATEGORY.SHORT_BLADE) lines.push(`Weapon value: ${items.tier[id - 1] + byte}`);
  else if (category <= CATEGORY.SHIELD) lines.push(`Armor value: ${items.tier[id - 1] + byte}`);
  else if (category === CATEGORY.SCROLL) {
    const known = player.knownSpellIds.includes(byte) ? ' (known)' : '';
    lines.splice(1, 1, `Spell: ${spells[byte - 1]?.name ?? '?'}${known}`);
  } else if (category === CATEGORY.USABLE) {
    lines.push(items.effectDescriptions[id - ITEM.WARP_RUNE]);
  } else if (category === CATEGORY.DAEDRIC) {
    lines.push(`Weapon value: ${20 + skillValue(fighterOf(player, items), 3)}`);
  }
  return {
    id, name, category, categoryName: categoryName(items, id), equipped, lines,
    actions: itemActions(player, slot, items, spells),
  };
}

export function bagAt(level, x, y) {
  return (level.bags || []).find((b) => b.x === x && b.y === y) ?? null;
}

// Puts an item on the floor, joining the bag already there. Each entry records
// who dropped it (gift points depend on that); the bag's flag is true only
// while everything in it was dropped by the player.
export function addToBag(level, x, y, { id, byte = 0, uid = 0 }, fromPlayer) {
  level.bags ??= [];
  let bag = bagAt(level, x, y);
  if (!bag) {
    bag = { x, y, items: [], fromPlayer };
    level.bags.push(bag);
  }
  const entry = { id, equipped: false, uid, byte, fromPlayer };
  bag.items.push(entry);
  bag.fromPlayer = bag.fromPlayer && fromPlayer;
  return entry;
}

// Drops onto the tile `level`, pos.x, pos.y. The conjured weapon just vanishes.
// Returns the removed entry, or null.
export function dropItem(player, slot, level, { x, y }) {
  const entry = removeItem(player, slot);
  if (entry && entry.id !== ITEM.DAEDRIC_WEAPON) addToBag(level, x, y, entry, true);
  return entry;
}

// Clears one active ailment at random. Returns its id, or null if there is none.
export function cureRandomAilment(player, roll) {
  const active = [1, 2, 3, 4, 5, 6, 7, 8].filter((id) => player.ailments & (1 << (id - 1)));
  if (!active.length) return null;
  const id = active[active.length === 1 ? 0 : roll(active.length) - 1];
  player.ailments &= ~(1 << (id - 1));
  return id;
}

// Uses a usable item. context: {
//   roll,                  // ointment
//   pos: {level,x,y,facing},   // Warp Rune
//   monster, monsters,     // killing runes: the monster ahead, world.data.monsters
// }
// Returns null if the item cannot be used, else { id, consumed, events }:
//   warp { pos, from }        move the player to pos
//   ailmentCured { id }
//   monsterKilled { monster } its hp is now 0; finish the death as for a blow
export function useItem(player, slot, items, context = {}) {
  if (!canUse(player, slot, items)) return null;
  const { id } = player.inventory[slot];
  const events = [];
  switch (id) {
    case ITEM.WARP_RUNE: {
      const { pos } = context;
      let to = RETURN_POINT;
      if (pos.level === RETURN_POINT.level && player.warpMark) to = player.warpMark;
      else player.warpMark = { level: pos.level, x: pos.x, y: pos.y, facing: pos.facing };
      events.push({ type: 'warp', pos: { ...to }, from: { ...pos } });
      break;
    }
    case ITEM.AILMENT_OINTMENT: {
      const cured = cureRandomAilment(player, context.roll);
      if (cured) events.push({ type: 'ailmentCured', id: cured });
      break;
    }
    case ITEM.HEALING_BALM: player.hp = player.maxHp; break;
    case ITEM.MAGICKA_POTION: player.magicka = player.maxMagicka; break;
    // Goes over the maximum until the next regeneration trims it.
    case ITEM.STAMINA_POTION: player.fatigue += 3 * player.maxMagicka; break;
    // The level-up itself is noticed at the next skill experience.
    case ITEM.EXPERIENCE_RUNE: player.levelXp += 1; break;
    case ITEM.RECOVERY_POTION:
      player.hp = player.maxHp;
      player.magicka = player.maxMagicka;
      break;
    case ITEM.BLIZZARD_RUNE: player.increaseHarm = true; break;
    case ITEM.GUARDIAN_RUNE: player.increaseArmor = true; break;
    case ITEM.CAMP_WARD: player.safeCamp = true; break;
    default: {
      const limit = KILL_LIMITS[id];
      const { monster, monsters } = context;
      if (limit === undefined || !monster) break;
      const { stats } = monsters[monster.type - 1];
      if (stats[4] <= limit && stats[10] <= limit) {
        monster.hp = 0;
        events.push({ type: 'monsterKilled', monster });
      }
    }
  }
  const consumed = id !== ITEM.CAMP_WARD;
  if (consumed) removeItem(player, slot);
  return { id, consumed, events };
}

// Points for a gift that has just reached the pack from a chest or a bag.
export function countGift(player, id, items) {
  if (categoryOf(items, id) === CATEGORY.GIFT) player.giftPoints += items.subType[id - 1];
}

// Replaces the pack with the class's gear, worn.
export function grantStartingItems(player, items) {
  player.inventory = [];
  for (const id of STARTING_GEAR[player.classIndex]) {
    addItem(player, id);
    equipItem(player, player.inventory.length - 1, items);
  }
}

// Death loses everything not worn. The original takes gifts too; keepGifts
// spares them. Effects, ailments and buffs are the caller's to clear.
export function stripOnDeath(player, items, { keepGifts = false } = {}) {
  const lost = [];
  player.inventory = player.inventory.filter((entry) => {
    const keep = entry.equipped || (keepGifts && categoryOf(items, entry.id) === CATEGORY.GIFT);
    if (!keep) lost.push(entry);
    return keep;
  });
  player.starFrost = false;
  return lost;
}

// The reward for naming the traitor. A full pack gives up a Warp Rune, or else
// its cheapest unworn sellable item. Returns { entry, removed }; entry is null
// only if nothing could make room (the bonus applies all the same).
export function grantStarFrost(player, items) {
  player.starFrost = true;
  let removed = null;
  if (!hasSpace(player)) {
    let slot = player.inventory.findIndex((e) => e.id === ITEM.WARP_RUNE);
    if (slot < 0) {
      let cheapest = Infinity;
      player.inventory.forEach((e, i) => {
        const price = sellPrice(items, e.id);
        if (!e.equipped && price > 0 && price < cheapest) {
          cheapest = price;
          slot = i;
        }
      });
    }
    removed = removeItem(player, slot);
  }
  return { entry: addItem(player, ITEM.STARFROST), removed };
}

// The Daedric Weapon spell: added and equipped, or null with a full pack.
export function grantDaedricWeapon(player, items) {
  const entry = addItem(player, ITEM.DAEDRIC_WEAPON);
  if (entry) equipItem(player, player.inventory.length - 1, items);
  return entry;
}

// When its timer ends: only a worn one is taken away.
export function removeDaedricWeapon(player) {
  return removeItem(player, player.inventory.findIndex(
    (e) => e.id === ITEM.DAEDRIC_WEAPON && e.equipped));
}
