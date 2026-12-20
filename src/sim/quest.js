// The quest: Eustacia, the four champions, rumors and clues, the traitor
// reveal, the siege and the endings (docs/spec/quest.md, sections 3 to 11).
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
// `strings` is npcstrings.json (strings[group][index]), `items` is itemsin.json.
// Functions mutate the quest and player passed in (shapes: docs/spec/state.md).
//
// quest = {                      // plain JSON; save and load it with the game
//   traitor,                     // 0..3, champion index
//   suspicion,                   // 0..3, new questions put to the traitor
//   flags: [96 booleans],        // 0..71  champion c was asked (what, whom): 18c + 3what + whom
//                                // 72..89 the answer to (what, whom) was the false one
//                                // 90..95 rumor fragment heard
//   rumorStep,                   // 0..5
//   eustaciaFirstVisit,
//   deathGreeting,
//   champions: [4 x { firstVisit, aid, befriend, threaten, interactions }],
//                                // befriend: 0 open, 1 used; threaten: 0 open, 1 used, 2 failed
//   accused,                     // null until the reveal, then the champion named
//   ambush,                      // null, or createAmbush() of camp.js once revealed
//   ended,                       // null | 'victory' | 'overrun'
// }
//
// Champions are numbered 0..3 throughout (npc.championIdx), in the order of
// CHAMPION_NAMES. Gift points, the warp mark, StarFrost and the special
// encounter live on the player.

import { createAmbush, tickAmbushSecond } from './camp.js';
import { rollOutcome, skillValue } from './combat.js';
import { grantStarFrost, removeItem } from './inventory.js';
import { NEW_GAME_START, RETURN_POINT } from './world.js';

export const CHAMPION_NAMES = ['Alhavara', 'Beatrice', 'Chung', 'Delacroix'];
// Skill indices each champion trains.
export const CHAMPION_SKILLS = [[7, 8, 10], [1, 3, 4], [0, 2, 5], [6, 12, 13]];
export const ASK_TOPICS = [
  'North wall defense', 'East wall defense', 'Arguing with governor',
  'Imperial aid', 'Ice tribes', 'Gates before attack',
];
// Index into this is the `entry` of clueLog().
export const CLUE_LOG_ENTRIES = [...CHAMPION_NAMES, 'Rumors'];
export const DEATH_SCREEN_MS = 5000;
export const SPEECHCRAFT = 13;

export const NO_NEW_RUMORS = 'I have no new rumors.';
export const NOTHING_TO_GIVE = 'You have nothing to give me!';
export const NO_INFORMATION = 'You have no information yet.';

const PERSONALITY = 6;
const GIFT_CATEGORY = 11;
const CHAMPION_LEVEL_IDS = [3, 12, 21, 30];
// Gift points needed for each rumor step above 0.
const ADVANCEMENT = [17, 29, 38, 49, 62];
// [traitor][fragment] -> offset from strings[9][5].
const RUMOR_OFFSETS = [
  [1, 3, 5, 8, 10, 12], [1, 2, 4, 7, 9, 12], [2, 3, 6, 7, 10, 11], [2, 4, 5, 8, 9, 11],
];
// Question topics 3 and 4 are the other way round in the statement blocks.
const TOPIC_ORDER = [0, 1, 2, 4, 3, 5];
const BEFRIEND_XP = [0, 2, 5, 8];

const KEY_ALT = 72;
const KEY_RUMOR = 90;

// Replaces one <TAG> per value, in order.
const fill = (text, ...values) => values.reduce((t, v) => t.replace('<TAG>', () => String(v)), text);

const freshChampion = () => ({ firstVisit: true, aid: 0, befriend: 0, threaten: 0, interactions: 0 });

// A new game. Pass `traitor` to keep the one of an older save (nothing is
// rolled then).
export function createQuest(roll, { traitor } = {}) {
  return {
    traitor: traitor ?? roll(4) - 1,
    suspicion: 0,
    flags: Array(96).fill(false),
    rumorStep: 0,
    eustaciaFirstVisit: true,
    deathGreeting: false,
    champions: CHAMPION_NAMES.map(freshChampion),
    accused: null,
    ambush: null,
    ended: null,
  };
}

// A level-up lets every champion be befriended and threatened again (NpcLogic.b
// in the original zeroes only those two states). Aid points, the attempt
// counters, first visits, heard rumors and Eustacia's greeting stay.
export function onLevelUp(quest) {
  for (const champion of quest.champions) {
    champion.befriend = 0;
    champion.threaten = 0;
  }
}

// Call for each step that changes tile (forward, back or strafe, not turns).
export function onPlayerStepped(quest) {
  quest.deathGreeting = false;
}

// ---- Eustacia ----

export function advancement(giftPoints) {
  return ADVANCEMENT.filter((needed) => giftPoints >= needed).length;
}

// Call once when the player talks to her. Returns the popup text, or null to go
// straight to her menu.
export function eustaciaGreeting(quest, player, strings) {
  const s = strings[4];
  const death = quest.deathGreeting ? [s[13]] : [];
  quest.deathGreeting = false;
  if (quest.eustaciaFirstVisit) {
    quest.eustaciaFirstVisit = false;
    quest.rumorStep = 0;
    return [...death, s[0], s[1], s[2]].join('\n \n');
  }
  // At most one step per visit.
  if (advancement(player.giftPoints || 0) > quest.rumorStep) quest.rumorStep++;
  return death[0] ?? null;
}

const rumorLine = (quest, fragment, strings) => strings[9][5 + RUMOR_OFFSETS[quest.traitor][fragment]];

export function eustaciaRumor(quest, strings, roll) {
  const unheard = [0, 1, 2, 3, 4, 5].filter((f) => !quest.flags[KEY_RUMOR + f]);
  if (!unheard.length || 6 - unheard.length > quest.rumorStep) return NO_NEW_RUMORS;
  const fragment = unheard[roll(unheard.length) - 1];
  quest.flags[KEY_RUMOR + fragment] = true;
  return fill(strings[4][3 + quest.rumorStep], rumorLine(quest, fragment, strings));
}

export function eustaciaCure(player, strings) {
  player.ailments = 0;
  return strings[4][9];
}

// Health and magicka only.
export function eustaciaRecover(player, strings) {
  player.hp = player.maxHp;
  player.magicka = player.maxMagicka;
  return strings[4][12];
}

// [{ id: 'last' | champion index, label }]
export function warpDestinations(quest) {
  const visited = CHAMPION_NAMES
    .map((label, id) => ({ id, label }))
    .filter(({ id }) => !quest.champions[id].firstVisit);
  return [{ id: 'last', label: 'Your last location' }, ...visited];
}

// { text, pos }. pos is null without a mark: show the text and return to her
// menu. Otherwise move the player, show the text, then return to the game.
export function warpToLastLocation(player, strings) {
  const mark = player.warpMark;
  return mark ? { text: strings[4][11], pos: { ...mark } } : { text: strings[4][10], pos: null };
}

// One tile south of the champion, facing north. No popup.
export function warpToChampion(world, champion) {
  const level = CHAMPION_LEVEL_IDS[champion];
  const npc = world.level(level).npcs.find((n) => n.championIdx === champion);
  return { level, x: npc.x, y: npc.y + 1, facing: 1 };
}

// ---- Champions ----

// Call once when the player talks to one.
export function championGreeting(quest, champion, strings, roll) {
  const state = quest.champions[champion];
  const s = strings[5 + champion];
  if (state.firstVisit) {
    state.firstVisit = false;
    return s[0];
  }
  return s[roll(3)];
}

// The Speechcraft contest behind Befriend and Threaten: 0..3, 3 best.
function persuade(quest, champion, player, bonus, roll) {
  const fighter = {
    fatigue: player.fatigue,
    starFrost: player.starFrost,
    skills: player.skillPairs.map(([rank], i) => (
      { rank, attrBonus: i === SPEECHCRAFT ? player.attrBonus?.[PERSONALITY] ?? 0 : 0 }
    )),
  };
  // The number of earlier attempts (never reset) is the difficulty of both actions.
  const diff = skillValue(fighter, SPEECHCRAFT, true) + bonus - quest.champions[champion].interactions;
  const clamp = (v) => Math.min(Math.max(v, 10), 95);
  const atk = clamp(20 + Math.trunc(player.attrs[PERSONALITY] / 2) + 5 * diff);
  return rollOutcome(atk, clamp(20 - 5 * diff), roll);
}

// Befriend and threaten return { text, outcome, speechcraftXp }. The caller
// gives the player that much Speechcraft experience through the normal skill
// advancement. outcome is null when the action was already used.
export function befriend(quest, champion, player, strings, roll) {
  const state = quest.champions[champion];
  const s = strings[5 + champion];
  if (state.befriend !== 0) return { text: s[4], outcome: null, speechcraftXp: 0 };
  const outcome = persuade(quest, champion, player, 0, roll);
  if (outcome !== 1) state.befriend = 1;
  if (outcome >= 2) state.aid++;
  state.interactions++;
  return { text: s[5 + outcome], outcome, speechcraftXp: BEFRIEND_XP[outcome] };
}

export function threaten(quest, champion, player, strings, roll) {
  const state = quest.champions[champion];
  const s = strings[5 + champion];
  if (state.threaten !== 0) return { text: s[4], outcome: null, speechcraftXp: 0 };
  const outcome = persuade(quest, champion, player, 3, roll);
  state.threaten = outcome >= 2 ? 1 : 2;
  if (outcome >= 2) state.aid++;
  state.interactions++;
  // The reply does not depend on the outcome.
  return { text: s[9], outcome, speechcraftXp: BEFRIEND_XP[outcome] };
}

// The "Train What?" entries.
export function trainChoices(champion, player, skillNames) {
  return CHAMPION_SKILLS[champion].map((skill) => {
    const rank = player.skillPairs[skill][0];
    return { skill, rank, label: `${skillNames[skill]} (${rank})` };
  });
}

// One aid for one rank. No cap, and no experience or level progress.
export function train(quest, champion, skill, player, strings, skillNames) {
  const state = quest.champions[champion];
  if (!CHAMPION_SKILLS[champion].includes(skill)) throw new Error(`champion ${champion} cannot train skill ${skill}`);
  if (state.aid === 0) return { text: strings[5 + champion][15], trained: false };
  state.aid--;
  const pair = player.skillPairs[skill];
  const rank = pair[0]++;
  const text = rank === 0
    ? fill(strings[9][1], skillNames[skill])
    : fill(strings[9][2], skillNames[skill], rank, rank + 1);
  return { text, trained: true };
}

// How much aid an item is worth to a champion, 0..3.
export function giftValue(items, champion, itemId) {
  if (items.typeGroup[itemId - 1] !== GIFT_CATEGORY) return 0;
  return ((items.tier[itemId - 1] & 0xFF) >> (6 - 2 * champion)) & 3;
}

// slot indexes player.inventory. An accepted item is removed from it.
// Returns { text, given: the removed entry or null }.
export function give(quest, champion, slot, player, items, strings) {
  const state = quest.champions[champion];
  const s = strings[5 + champion];
  const entry = player.inventory[slot];
  if (!entry) return { text: NOTHING_TO_GIVE, given: null };
  if (state.befriend === 2 || state.threaten === 2) return { text: s[11], given: null };
  const value = giftValue(items, champion, entry.id);
  if (value === 0) return { text: s[11], given: null };
  removeItem(player, slot);
  state.aid += value;
  state.befriend = 0;
  state.threaten = 0;
  return { text: s[11 + value], given: entry };
}

// Check before showing "Ask about what?": a line when there is no aid, else null.
export function askRefusal(quest, champion, strings) {
  return quest.champions[champion].aid === 0 ? strings[5 + champion][15] : null;
}

// The champions "Ask about whom?" lists; `whom` in ask() indexes this.
export const askTargets = (champion) => [0, 1, 2, 3].filter((c) => c !== champion);

const statement = (strings, champion, what, whom, lie) => (
  strings[9][(lie ? 42 : 18) + 6 * askTargets(champion)[whom] + TOPIC_ORDER[what]]
);

// Returns { text, asked }. asked is true when this was a new question and cost
// one aid. Only the traitor lies.
export function ask(quest, champion, what, whom, strings, roll) {
  const refusal = askRefusal(quest, champion, strings);
  if (refusal !== null) return { text: refusal, asked: false };
  const key = 18 * champion + 3 * what + whom;
  const alt = KEY_ALT + 3 * what + whom;
  if (quest.flags[key]) {
    // Original quirk: `alt` is shared, so an innocent can repeat the lie.
    return { text: statement(strings, champion, what, whom, quest.flags[alt]), asked: false };
  }
  quest.flags[key] = true;
  quest.champions[champion].aid--;
  let lie = false;
  if (champion === quest.traitor) {
    quest.suspicion = Math.min(3, quest.suspicion + 1);
    lie = quest.suspicion === 2 || (quest.suspicion === 3 && roll(100) <= 20);
    if (lie) quest.flags[alt] = true;
  }
  return { text: statement(strings, champion, what, whom, lie), asked: true };
}

// Where "Warp to camp" (Yes) puts the player. The warp mark is not changed.
export const championWarp = () => ({ ...RETURN_POINT });

// ---- Clue log ----

// entry indexes CLUE_LOG_ENTRIES. Returns { title, text, lines }.
export function clueLog(quest, entry, strings) {
  const lines = [];
  if (entry === CHAMPION_NAMES.length) {
    for (let f = 0; f < 6; f++) {
      if (quest.flags[KEY_RUMOR + f]) lines.push(rumorLine(quest, f, strings));
    }
  } else {
    for (let what = 0; what < 6; what++) {
      for (let whom = 0; whom < 3; whom++) {
        if (!quest.flags[18 * entry + 3 * what + whom]) continue;
        const lie = entry === quest.traitor && quest.flags[KEY_ALT + 3 * what + whom];
        lines.push(statement(strings, entry, what, whom, lie));
      }
    }
  }
  return { title: CLUE_LOG_ENTRIES[entry], lines, text: lines.join('\n') || NO_INFORMATION };
}

// ---- Reveal Traitor ----

export const canReveal = (quest) => quest.accused === null && !quest.ended;

// The texts of the screens before the choice: popup, Yes/No, list.
export function revealScreens(strings) {
  return {
    title: 'Reveal Traitor',
    warning: strings[9][66],
    question: strings[9][67],
    whom: 'Who is the Traitor?',
    names: [...CHAMPION_NAMES],
  };
}

// The one accusation. Returns null if it was already made, else
// { correct, title, text, pos, dropped }: move the player to pos, show the
// popup, and resume the game on OK. The siege starts with the next second.
// dropped is the inventory entry given up to make room for the StarFrost.
export function revealTraitor(quest, champion, player, items, strings) {
  if (!canReveal(quest)) return null;
  const correct = champion === quest.traitor;
  quest.accused = champion;
  quest.ambush = createAmbush(correct);
  player.specialEncounterResolved = true;
  const dropped = correct ? grantStarFrost(player, items).removed : null;
  const verdict = correct ? strings[9][70] : fill(strings[9][72], CHAMPION_NAMES[quest.traitor]);
  return {
    correct,
    title: 'Reveal Traitor',
    text: [strings[9][68], strings[9][69], verdict].join('\n'),
    pos: { ...NEW_GAME_START },
    dropped,
  };
}

// ---- Siege and endings ----

// From the accusation until victory or game over.
export const siegeRunning = (quest) => Boolean(quest?.ambush) && !quest.ended;

// Call once per second of unpaused time, also while camping or dead. The waves
// arrive on whatever level the player is on. pos = { level, x, y }.
// Returns { monsters, message, gameOver } as tickAmbushSecond() does.
export function tickSiege(quest, { world, pos }, roll) {
  if (!quest.ambush || quest.ended) return { monsters: [], message: null, gameOver: false };
  const result = tickAmbushSecond(quest.ambush, { world, pos: { level: pos.level }, avoid: pos }, roll);
  if (result.gameOver) endGame(quest, 'overrun');
  return result;
}

// ending: 'victory' | 'overrun'. The first one stands.
export function endGame(quest, ending) {
  quest.ended ??= ending;
  quest.ambush = null;
  return quest.ended;
}

// Call for every monster the player kills (type is 1-based). Returns 'victory'
// when the final boss falls, else null.
export function monsterKilled(quest, player, type) {
  if (type === 41) player.specialEncounterResolved = true;
  return type === 42 ? endGame(quest, 'victory') : null;
}

// The last screen of a finished game: { title, text }, or null while it runs.
export function endScreen(quest, strings) {
  if (quest.ended === 'victory') {
    return { title: 'Victory!', text: [74, 75, 76].map((i) => strings[9][i]).join('\n') };
  }
  if (quest.ended === 'overrun') {
    return { title: 'Game Over', text: fill(strings[9][73], CHAMPION_NAMES[quest.traitor]) };
  }
  return null;
}

// Death does not end the game. Returns the screen to show and where to wake.
// The quest's part is done here (greeting, StarFrost); restoring the player and
// dropping unequipped items is the caller's.
export function onDeath(quest, player) {
  quest.deathGreeting = true;
  player.starFrost = false;
  return { title: "You're Dead!", durationMs: DEATH_SCREEN_MS, pos: { ...RETURN_POINT } };
}
