import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as inv from '../src/sim/inventory.js';
import { readData } from './helpers.js';

const items = readData('itemsin.json');
const spells = readData('spellsin.json');
const monsters = readData('monstersin.json').stats.map((stats) => ({ stats }));

const noRoll = () => assert.fail('unexpected roll');

function makePlayer(extra = {}) {
  return {
    classIndex: 0, hp: 10, maxHp: 50, magicka: 5, maxMagicka: 40, fatigue: 20, maxFatigue: 100,
    levelXp: 0, gold: 0, giftPoints: 0, ailments: 0, spellDurations: new Array(25).fill(0),
    skillPairs: Array.from({ length: 14 }, () => [5, 40, 0]), knownSpellIds: [], inventory: [],
    warpMark: null, increaseHarm: false, increaseArmor: false, safeCamp: false, starFrost: false,
    ...extra,
  };
}

const withItems = (ids, extra) => {
  const player = makePlayer(extra);
  for (const id of ids) inv.addItem(player, id);
  return player;
};

test('the pack holds 24 entries with distinct ids', () => {
  const player = withItems(new Array(24).fill(1));
  assert.equal(inv.addItem(player, 1), null);
  assert.equal(new Set(player.inventory.map((e) => e.uid)).size, 24);
  inv.removeItem(player, 0);
  assert.equal(inv.addItem(player, 2, 0, 5).uid, 25); // 5 is taken
});

test('every class starts wearing its two items', () => {
  for (let classIndex = 0; classIndex < 7; classIndex++) {
    const player = makePlayer({ classIndex });
    inv.grantStartingItems(player, items);
    assert.equal(player.inventory.length, 2);
    assert.ok(player.inventory.every((e) => e.equipped));
    assert.ok(inv.equippedGear(player, items)[0] && inv.equippedGear(player, items)[1]);
  }
});

test('equipping replaces the occupant; weapon and armour totals follow', () => {
  const player = withItems([1, 7, 22, 52]);
  assert.equal(inv.equipItem(player, 0, items), true);
  assert.equal(inv.equipItem(player, 1, items), true);
  assert.equal(player.inventory[0].equipped, false);
  assert.equal(inv.equipItem(player, 3, items), false); // a gift
  inv.equipItem(player, 2, items);
  assert.equal(inv.weaponDamage(player, items), 18);
  assert.equal(inv.armorValue(player, items), 4); // 4 * 10 / 10
  player.increaseHarm = true;
  assert.equal(inv.weaponDamage(player, items), 43);
  assert.equal(inv.unequipItem(player, 1), true);
  assert.equal(inv.equippedGear(player, items)[0], null);
});

test('dropping makes one bag per tile and the conjured weapon vanishes', () => {
  const player = withItems([1, 2]);
  inv.equipItem(player, 0, items);
  const level = {};
  inv.dropItem(player, 0, level, { x: 3, y: 4 });
  inv.dropItem(player, 0, level, { x: 3, y: 4 });
  assert.equal(level.bags.length, 1);
  assert.equal(level.bags[0].fromPlayer, true);
  assert.deepEqual(level.bags[0].items.map((e) => [e.id, e.equipped]), [[1, false], [2, false]]);
  inv.grantDaedricWeapon(player, items);
  inv.dropItem(player, 0, level, { x: 9, y: 9 });
  assert.equal(level.bags.length, 1);
  assert.equal(player.inventory.length, 0);
});

test('every usable item does its work and is used up, except the Camp Ward', () => {
  const use = (id, extra, context) => {
    const player = withItems([id], extra);
    const result = inv.useItem(player, 0, items, { roll: noRoll, ...context });
    return { player, result };
  };
  assert.equal(use(89).player.hp, 50);
  assert.equal(use(90).player.magicka, 40);
  assert.equal(use(91).player.fatigue, 140);
  assert.equal(use(92).player.levelXp, 1);
  assert.deepEqual([use(93).player.hp, use(93).player.magicka], [50, 40]);
  assert.equal(use(94).player.increaseHarm, true);
  assert.equal(use(95).player.increaseArmor, true);
  const ward = use(96);
  assert.deepEqual([ward.player.safeCamp, ward.result.consumed, ward.player.inventory.length], [true, false, 1]);
  assert.equal(use(89).player.inventory.length, 0);
  assert.equal(inv.useItem(withItems([1]), 0, items), null);
});

test('the ointment cures one ailment, rolling only when there is a choice', () => {
  const one = withItems([88], { ailments: 0b100 });
  assert.deepEqual(inv.useItem(one, 0, items, { roll: noRoll }).events, [{ type: 'ailmentCured', id: 3 }]);
  const two = withItems([88], { ailments: 0b101 });
  inv.useItem(two, 0, items, { roll: () => 2 });
  assert.equal(two.ailments, 0b001);
});

test('the Warp Rune marks, goes to camp, and comes back', () => {
  const pos = { level: 4, x: 7, y: 8, facing: 2 };
  const player = withItems([87, 87]);
  const out = inv.useItem(player, 0, items, { pos }).events[0];
  assert.deepEqual(out.pos, { level: 1, x: 13, y: 6, facing: 4 });
  assert.deepEqual(player.warpMark, pos);
  const back = inv.useItem(player, 0, items, { pos: out.pos }).events[0];
  assert.deepEqual(back.pos, pos);
  assert.equal(player.inventory.length, 0);
});

test('killing runes respect the monster strength and are used up anyway', () => {
  const rune = (id, type) => {
    const player = withItems([id]);
    const monster = { type, hp: 30 };
    const { events } = inv.useItem(player, 0, items, { monster, monsters });
    return [monster.hp, events.length, player.inventory.length];
  };
  assert.deepEqual(rune(97, 11), [0, 1, 0]); // 12 and 10
  assert.deepEqual(rune(97, 14), [30, 0, 0]); // 15
  assert.deepEqual(rune(98, 14), [0, 1, 0]);
  assert.deepEqual(rune(99, 42), [30, 0, 0]);
});

test('scrolls are learned once, and only with the skill', () => {
  const player = makePlayer();
  inv.addItem(player, 86, 11);
  player.skillPairs[4] = [0, 40, 0];
  assert.equal(inv.learnSpell(player, 0, items, spells), null);
  player.skillPairs[4] = [1, 40, 0];
  assert.deepEqual(inv.itemDetail(player, 0, items, spells).actions, ['drop', 'learn']);
  assert.equal(inv.learnSpell(player, 0, items, spells), 11);
  assert.deepEqual([player.knownSpellIds, player.inventory.length], [[11], 0]);
  inv.addItem(player, 86, 11);
  assert.equal(inv.canLearn(player, 0, items, spells), false);
  assert.match(inv.itemDetail(player, 0, items, spells).lines[1], /Damage \(known\)$/);
});

test('item text by category', () => {
  const player = withItems([1, 27, 88, 101]);
  const lines = (slot) => inv.itemDetail(player, slot, items, spells).lines;
  assert.deepEqual(lines(0), ['Hatchet', 'Axe', 'Weapon value: 16']);
  assert.equal(lines(1)[2], 'Armor value: 8');
  assert.equal(lines(2)[2], 'Cures ailment');
  assert.equal(lines(3)[2], 'Weapon value: 25');
});

test('death takes everything not worn', () => {
  const player = withItems([1, 2, 52], { starFrost: true });
  inv.equipItem(player, 0, items);
  assert.equal(inv.stripOnDeath(player, items).length, 2);
  assert.deepEqual([player.inventory.map((e) => e.id), player.starFrost], [[1], false]);
  const kept = withItems([2, 52]);
  inv.stripOnDeath(kept, items, { keepGifts: true });
  assert.deepEqual(kept.inventory.map((e) => e.id), [52]);
});

test('the StarFrost takes a Warp Rune first, else the cheapest unworn sellable item', () => {
  const rune = withItems([...new Array(23).fill(6), 87]);
  assert.equal(inv.grantStarFrost(rune, items).removed.id, 87);
  const cheap = withItems([42, ...new Array(22).fill(6), 33]);
  inv.equipItem(cheap, 0, items); // the cheapest of all, but worn
  assert.equal(inv.grantStarFrost(cheap, items).removed.id, 33);
  assert.equal(cheap.inventory.at(-1).id, 100);
  assert.equal(cheap.starFrost, true);
});
