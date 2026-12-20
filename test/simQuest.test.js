import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as q from '../src/sim/quest.js';
import { createWorld, flagsAt, NPC, RETURN_POINT } from '../src/sim/world.js';
import { readData } from './helpers.js';

const strings = readData('npcstrings.json');
const items = readData('itemsin.json');
const { skillNames } = readData('charin.json');
const monsters = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsters.names.map((name, i) => ({ name, stats: monsters.stats[i] })),
  items,
  drops: readData('droppeditemsin.json'),
};

// Returns the given results in turn and fails on any other roll.
function script(...values) {
  const roll = (n) => {
    assert.ok(values.length, `unexpected R(${n})`);
    const value = values.shift();
    assert.ok(value <= n, `R(${n}) scripted ${value}`);
    return value;
  };
  roll.left = () => values.length;
  return roll;
}

const entry = (id, uid, equipped = false) => ({ id, uid, equipped, byte: 0 });

const makePlayer = (extra = {}) => ({
  attrs: [40, 40, 40, 40, 40, 40, 50, 40], attrBonus: Array(8).fill(0),
  hp: 3, maxHp: 40, magicka: 1, maxMagicka: 30, fatigue: 60, maxFatigue: 65,
  skillPairs: Array.from({ length: 14 }, () => [0, 30, 0]),
  ailments: 5, giftPoints: 0, warpMark: null, starFrost: false,
  specialEncounterResolved: false, inventory: [], ...extra,
});

const quest = (traitor = 0) => q.createQuest(script(), { traitor });

test('a new quest rolls the traitor and survives JSON', () => {
  const state = q.createQuest(script(3));
  assert.equal(state.traitor, 2);
  assert.equal(state.flags.length, 96);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.equal(quest(1).traitor, 1);
});

test('Eustacia greets once in full, then raises the rumor step one visit at a time', () => {
  const state = quest();
  const player = makePlayer({ giftPoints: 40 });
  assert.equal(q.eustaciaGreeting(state, player, strings), strings[4].slice(0, 3).join('\n \n'));
  assert.equal(state.rumorStep, 0);
  assert.equal(q.eustaciaGreeting(state, player, strings), null);
  assert.equal(state.rumorStep, 1);
  q.eustaciaGreeting(state, player, strings);
  q.eustaciaGreeting(state, player, strings);
  q.eustaciaGreeting(state, player, strings);
  assert.equal(state.rumorStep, 3);
  assert.deepEqual([0, 16, 17, 29, 38, 49, 61, 62].map(q.advancement), [0, 0, 1, 2, 3, 4, 4, 5]);
});

test('the death line shows once, and walking drops it', () => {
  const state = quest();
  const player = makePlayer({ starFrost: true });
  const death = q.onDeath(state, player);
  assert.deepEqual([death.durationMs, death.pos, player.starFrost], [5000, RETURN_POINT, false]);
  assert.ok(q.eustaciaGreeting(state, player, strings).startsWith(strings[4][13]));
  q.onDeath(state, player);
  assert.equal(q.eustaciaGreeting(state, player, strings), strings[4][13]);
  assert.equal(q.eustaciaGreeting(state, player, strings), null);
  q.onDeath(state, player);
  q.onPlayerStepped(state);
  assert.equal(q.eustaciaGreeting(state, player, strings), null);
});

test('rumors are limited by the step and never repeat', () => {
  const state = quest(1);
  const first = q.eustaciaRumor(state, strings, script(6));
  assert.equal(first, strings[4][3].replace('<TAG>', strings[9][5 + 12]));
  assert.equal(q.eustaciaRumor(state, strings, script()), q.NO_NEW_RUMORS);
  state.rumorStep = 5;
  for (let left = 5; left > 0; left--) q.eustaciaRumor(state, strings, script(1));
  assert.equal(q.eustaciaRumor(state, strings, script()), q.NO_NEW_RUMORS);
  // Listed in fragment order, unframed.
  assert.deepEqual(q.clueLog(state, 4, strings).lines, [1, 2, 4, 7, 9, 12].map((o) => strings[9][5 + o]));
});

test('cure, recovery and the two warps', () => {
  const state = quest();
  const player = makePlayer();
  assert.equal(q.eustaciaCure(player, strings), strings[4][9]);
  assert.equal(player.ailments, 0);
  q.eustaciaRecover(player, strings);
  assert.deepEqual([player.hp, player.magicka, player.fatigue], [40, 30, 60]);

  assert.deepEqual(q.warpToLastLocation(player, strings), { text: strings[4][10], pos: null });
  player.warpMark = { level: 5, x: 2, y: 3, facing: 2 };
  assert.deepEqual(q.warpToLastLocation(player, strings), { text: strings[4][11], pos: player.warpMark });

  assert.deepEqual(q.warpDestinations(state).map((d) => d.id), ['last']);
  q.championGreeting(state, 2, strings, script());
  assert.deepEqual(q.warpDestinations(state).map((d) => d.id), ['last', 2]);
  const world = createWorld(data);
  for (let champion = 0; champion < 4; champion++) {
    const pos = q.warpToChampion(world, champion);
    assert.ok(flagsAt(world, pos.level, pos.x, pos.y - 1) & NPC);
    assert.equal(pos.facing, 1);
  }
  assert.deepEqual(q.championWarp(), RETURN_POINT);
});

test('champions greet with the first line once', () => {
  const state = quest();
  assert.equal(q.championGreeting(state, 1, strings, script()), strings[6][0]);
  assert.equal(q.championGreeting(state, 1, strings, script(3)), strings[6][3]);
});

test('befriend: the four outcomes', () => {
  // Speechcraft 0, Personality 50: atk 45, def 20.
  // [rolls, outcome, aid, befriend state, Speechcraft xp]
  const cases = [
    [[20, 46], 0, 0, 1, 0], // only the defence succeeds
    [[15, 10], 1, 0, 0, 2], // both succeed, second roll lower
    [[60, 50], 1, 0, 0, 2], // both fail, second roll lower
    [[20, 45], 2, 1, 1, 5], // both succeed, second roll higher
    [[21, 46], 2, 1, 1, 5], // both fail, second roll higher
    [[21, 45], 3, 1, 1, 8], // only the attack succeeds
  ];
  for (const [rolls, outcome, aid, used, xp] of cases) {
    const state = quest();
    const result = q.befriend(state, 0, makePlayer(), strings, script(...rolls));
    assert.deepEqual(result, { text: strings[5][5 + outcome], outcome, speechcraftXp: xp });
    assert.deepEqual([state.champions[0].aid, state.champions[0].befriend], [aid, used]);
  }
  const state = quest();
  q.befriend(state, 0, makePlayer(), strings, script(21, 45));
  const again = q.befriend(state, 0, makePlayer(), strings, script());
  assert.deepEqual(again, { text: strings[5][4], outcome: null, speechcraftXp: 0 });
});

test('threaten locks after one try, always answers alike, and a failure refuses gifts', () => {
  const state = quest();
  // Threaten adds 3 Speechcraft: atk 60, def 10 (clamped from 5).
  const player = makePlayer({ inventory: [entry(52, 1)] });
  const failed = q.threaten(state, 0, player, strings, script(10, 61));
  assert.deepEqual([failed.outcome, failed.text, state.champions[0].threaten], [0, strings[5][9], 2]);
  assert.equal(q.threaten(state, 0, player, strings, script()).text, strings[5][4]);
  assert.deepEqual(q.give(state, 0, 0, player, items, strings), { text: strings[5][11], given: null });
  assert.equal(player.inventory.length, 1);

  const other = quest();
  const won = q.threaten(other, 0, player, strings, script(11, 60));
  assert.deepEqual([won.outcome, won.text, other.champions[0].threaten, other.champions[0].aid],
    [3, strings[5][9], 1, 1]);
});

test('the befriend state, the attribute bonus and StarFrost all enter the roll', () => {
  const state = quest();
  state.champions[0].befriend = 1;
  // diff = 0 + 3 - 1 = 2: atk 55.
  assert.equal(q.threaten(state, 0, makePlayer(), strings, script(11, 55)).outcome, 3);
  // diff = 0 + 9 / 3 + 4 = 7: atk 80.
  const player = makePlayer({ starFrost: true, attrBonus: [0, 0, 0, 0, 0, 0, 9, 0] });
  assert.equal(q.befriend(quest(), 0, player, strings, script(11, 80)).outcome, 3);
});

test('gifts are worth their two affinity bits and reopen both actions', () => {
  for (let champion = 0; champion < 4; champion++) {
    for (let id = 52; id <= 85; id++) assert.ok(q.giftValue(items, champion, id) <= 3);
  }
  // Winter Shawl: -79 is 0b10110001.
  assert.deepEqual([0, 1, 2, 3].map((c) => q.giftValue(items, c, 52)), [2, 3, 0, 1]);
  const state = quest();
  Object.assign(state.champions[1], { befriend: 1, threaten: 1 });
  const player = makePlayer({ inventory: [entry(1, 1, true), entry(52, 2)] });
  assert.equal(q.give(state, 1, 0, player, items, strings).text, strings[6][11]);
  const result = q.give(state, 1, 1, player, items, strings);
  assert.equal(result.text, strings[6][14]);
  assert.equal(result.given.uid, 2);
  assert.deepEqual(player.inventory, [entry(1, 1, true)]);
  assert.deepEqual([state.champions[1].aid, state.champions[1].befriend, state.champions[1].threaten], [3, 0, 0]);
});

test('training costs one aid and uses the two rank messages', () => {
  const state = quest();
  const player = makePlayer();
  assert.equal(q.train(state, 2, 0, player, strings, skillNames).text, strings[7][15]);
  state.champions[2].aid = 2;
  assert.equal(q.train(state, 2, 0, player, strings, skillNames).text, 'You have learned the skill Axe! (Rank 1)');
  assert.equal(q.train(state, 2, 0, player, strings, skillNames).text, 'Axe rank increased from 1 to 2!');
  assert.deepEqual(player.skillPairs[0], [2, 30, 0]);
  assert.equal(state.champions[2].aid, 0);
  assert.equal(q.trainChoices(2, player, skillNames)[0].label, 'Axe (2)');
});

test('questions: statement blocks, cost and free repeats', () => {
  const state = quest(3);
  assert.equal(q.ask(state, 0, 0, 0, strings, script()).text, strings[5][15]);
  state.champions[0].aid = 2;
  assert.deepEqual(q.askTargets(1), [0, 2, 3]);
  // "Imperial aid" about Beatrice is the fifth line of her block.
  assert.deepEqual(q.ask(state, 0, 3, 0, strings, script()), { text: strings[9][28], asked: true });
  assert.deepEqual(q.ask(state, 0, 3, 0, strings, script()), { text: strings[9][28], asked: false });
  assert.equal(state.champions[0].aid, 1);
  assert.equal(q.ask(state, 0, 4, 2, strings, script()).text, strings[9][39]);
  assert.equal(q.ask(state, 0, 3, 0, strings, script()).text, strings[5][15], 'no aid, not even a repeat');
});

test('only the traitor lies: the second new question, then one in five', () => {
  const state = quest(1);
  state.champions[1].aid = 4;
  assert.equal(q.ask(state, 1, 0, 0, strings, script()).text, strings[9][18]);
  assert.equal(q.ask(state, 1, 1, 0, strings, script()).text, strings[9][42 + 1]);
  assert.equal(q.ask(state, 1, 2, 0, strings, script(21)).text, strings[9][20]);
  assert.equal(q.ask(state, 1, 5, 0, strings, script(20)).text, strings[9][42 + 5]);
  assert.equal(state.suspicion, 3);
  assert.deepEqual(q.clueLog(state, 1, strings).lines, [18, 43, 20, 47].map((i) => strings[9][i]));
  assert.equal(q.clueLog(state, 0, strings).text, q.NO_INFORMATION);

  // The original's shared lie flag: an innocent's first answer is true, a
  // repeat of the same (what, whom) is not, and the log keeps the truth.
  state.champions[0].aid = 2;
  const truth = q.ask(state, 0, 1, 0, strings, script()).text;
  assert.equal(truth, strings[9][25]);
  assert.equal(q.ask(state, 0, 1, 0, strings, script()).text, strings[9][49]);
  assert.deepEqual(q.clueLog(state, 0, strings).lines, [truth]);
});

test('a level-up lets champions be befriended again but keeps what was learned', () => {
  const state = quest();
  state.champions[0] = { firstVisit: false, aid: 3, befriend: 1, threaten: 2, interactions: 4 };
  state.flags[0] = true;
  state.suspicion = 2;
  state.eustaciaFirstVisit = false;
  q.onLevelUp(state);
  // Only the befriend and threaten states reset (NpcLogic.b in the original).
  assert.deepEqual(state.champions[0], { firstVisit: false, aid: 3, befriend: 0, threaten: 0, interactions: 4 });
  assert.deepEqual([state.flags[0], state.suspicion, state.eustaciaFirstVisit], [true, 2, false]);
});

test('a correct accusation happens once, grants the StarFrost and starts the waves', () => {
  const state = quest(2);
  const player = makePlayer({ inventory: [entry(1, 7, true)] });
  const result = q.revealTraitor(state, 2, player, items, strings);
  assert.equal(result.correct, true);
  assert.equal(result.text, [68, 69, 70].map((i) => strings[9][i]).join('\n'));
  assert.deepEqual(result.pos, { level: 1, x: 9, y: 9, facing: 1 });
  assert.deepEqual(state.ambush, { seconds: 1, correct: true });
  assert.ok(player.starFrost && player.specialEncounterResolved);
  assert.deepEqual(player.inventory[1], entry(100, 8));
  assert.equal(q.canReveal(state), false);
  assert.equal(q.revealTraitor(state, 2, player, items, strings), null);
});

test('a wrong accusation names the real traitor and gives nothing', () => {
  const state = quest(2);
  const player = makePlayer();
  const result = q.revealTraitor(state, 0, player, items, strings);
  assert.ok(result.text.endsWith(strings[9][72].replace('<TAG>', 'Chung')));
  assert.deepEqual(state.ambush, { seconds: 1, correct: false });
  assert.equal(player.starFrost, false);
  assert.deepEqual(player.inventory, []);
});

test('the StarFrost makes room in a full pack', () => {
  const pack = (fill) => Array.from({ length: 24 }, (_, i) => fill(i));
  const withRune = makePlayer({ inventory: pack((i) => entry(i === 5 ? 87 : 1, i + 1)) });
  assert.equal(q.revealTraitor(quest(0), 0, withRune, items, strings).dropped.id, 87);
  // Item 1 sells for 7, item 7 for 12; the equipped one is kept.
  const without = makePlayer({ inventory: pack((i) => entry(i < 2 ? 1 : 7, i + 1, i === 0)) });
  assert.equal(q.revealTraitor(quest(0), 0, without, items, strings).dropped.uid, 2);
  assert.equal(without.inventory.length, 24);
  assert.deepEqual(without.inventory.at(-1), entry(100, 25));
});

test('waves arrive on the player\'s level until it is overrun', () => {
  const state = quest(0);
  q.revealTraitor(state, 1, makePlayer(), items, strings);
  const world = createWorld(data);
  world.level(2).monsters.length = 0;
  let seed = 0;
  const roll = (n) => 1 + (seed++ * 7) % n;
  const context = { world, pos: { level: 2, x: 9, y: 9 } };
  let waves = 0;
  for (let second = 2; second <= 80 && !state.ended; second++) {
    waves += q.tickSiege(state, context, roll).monsters.length;
  }
  assert.equal(waves, 6);
  assert.equal(world.level(2).monsters.length, 6);
  assert.equal(state.ended, 'overrun');
  assert.equal(state.ambush, null);
  assert.deepEqual(q.tickSiege(state, context, script()).monsters, []);
  const end = q.endScreen(state, strings);
  assert.equal(end.title, 'Game Over');
  assert.equal(end.text, strings[9][73].replace('<TAG>', 'Alhavara'));
});

test('killing the boss wins; the roamer only resolves its encounter', () => {
  const state = quest();
  const player = makePlayer();
  assert.equal(q.endScreen(state, strings), null);
  assert.equal(q.monsterKilled(state, player, 41), null);
  assert.equal(player.specialEncounterResolved, true);
  assert.equal(q.monsterKilled(state, player, 42), 'victory');
  assert.equal(q.endScreen(state, strings).text, [74, 75, 76].map((i) => strings[9][i]).join('\n'));
  assert.equal(q.canReveal(state), false);
});
