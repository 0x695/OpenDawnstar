// Minimal shim for javax.microedition.rms.RecordStore, backed by localStorage.
//
// `character` is the player record of docs/spec/state.md, the only copy of
// everything about the character; `progress` is the world around it.

import { SKILL_ATTRIBUTE } from './sim/advance.js';
import { createPlayer } from './sim/player.js';
import { createQuest } from './sim/quest.js';

const PREFIX = 'dawnstar_';

// Bump SAVE_VERSION when the shape of anything stored below changes, and add
// the step that upgrades the previous version to MIGRATIONS.
export const SAVE_VERSION = 4;

// MIGRATIONS[n] upgrades a version n save to version n + 1.
const MIGRATIONS = [
  () => {}, // 0 -> 1: saves from before versioning already have this shape
  // 1 -> 2: progress is per level. The dungeon layouts changed, so positions,
  // kills and chests inside them mean nothing now; only a camp position
  // carries over. "Dungeon 1" no longer exists and becomes the camp.
  () => {
    const old = readJson('progress');
    if (!old) return;
    const inCamp = old.scene === 'camp';
    const level = !inCamp && old.dungeonIndex >= 2 && old.dungeonIndex <= 37 ? old.dungeonIndex : 1;
    saveProgress({
      level,
      pos: inCamp ? old.playerPos || null : null,
      mark: null,
      levels: {},
      player: old.player,
    });
  },
  // 2 -> 3: one player record. Before, `character` held name, class, gold and
  // items, and `progress.player` held the rest. Applies to the manual save too.
  ({ classStats }) => {
    const character = readJson('character');
    if (character) {
      const next = upgradeToV3(character, readJson('progress'), classStats);
      saveCharacter(next.character);
      if (next.progress) saveProgress(next.progress);
    }
    const slot = readJson('slot');
    if (slot && slot.character) {
      const next = upgradeToV3(slot.character, slot.progress, classStats);
      localStorage.setItem(PREFIX + 'slot', JSON.stringify({ ...slot, ...next }));
    }
  },
  // 3 -> 4: the quest was rewritten. Only the traitor carries over, and a
  // running siege, which moves from progress into the quest. Manual save too.
  ({ roll }) => {
    const quest = readJson('quest');
    if (quest || readJson('character')) {
      const next = upgradeToV4(quest, readJson('progress'), roll);
      saveQuestState(next.quest);
      if (next.progress) saveProgress(next.progress);
    }
    const slot = readJson('slot');
    if (slot && slot.character) {
      const next = upgradeToV4(slot.quest, slot.progress, roll);
      localStorage.setItem(PREFIX + 'slot', JSON.stringify({ ...slot, ...next }));
    }
  },
];

function upgradeToV4(old, progress, roll) {
  const quest = createQuest(roll, { traitor: old?.traitorIndex });
  if (!progress) return { quest, progress };
  const { ambush, ...rest } = progress;
  if (ambush) Object.assign(quest, { ambush, accused: old?.accused ?? null });
  return { quest, progress: rest };
}

const MAX_SLOTS = 24;
const GIFT_IDS = [[52, 64, 1], [65, 76, 3], [77, 85, 5]]; // first, last, points
const DAEDRIC_ID = 101;
const giftPointsOf = (id) => GIFT_IDS.find(([first, last]) => id >= first && id <= last)?.[2] ?? 0;

// Old inventory: [{ index (0-based), name }], with `equipped` a list of indexes
// by slot. A worn item could be missing from the inventory (death removed it
// there but left it worn), so worn items are collected first.
function upgradeInventory(character, conjured) {
  const carried = (character.inventory || []).filter((it) => Number.isInteger(it?.index)).map((it) => it.index + 1);
  const worn = [];
  for (const index of character.equipped || []) {
    if (index === null || index === undefined) continue;
    const at = carried.indexOf(index + 1);
    if (at >= 0) carried.splice(at, 1);
    worn.push(index + 1);
  }
  // Over the new 24 slot limit, gifts are kept before other carried items.
  carried.sort((a, b) => Boolean(giftPointsOf(b)) - Boolean(giftPointsOf(a)));
  return [...worn.map((id) => [id, true]), ...carried.map((id) => [id, false])]
    // A conjured blade without a running spell would never go away.
    .filter(([id]) => id !== DAEDRIC_ID || conjured)
    .slice(0, MAX_SLOTS)
    .map(([id, equipped], i) => ({ id, equipped, uid: i + 1, byte: 0 }));
}

// classStats: charin.json `classStats`. Attributes were not saved before, so
// they come from the class table; maxima follow from them.
function upgradeToV3(character, progress, classStats) {
  // Already a player record.
  if (character.skillPairs) return { character, progress };
  const classIndex = classStats[character.classIndex] ? character.classIndex : 0;
  const row = classStats[classIndex];
  const player = createPlayer(character.name, row);
  const old = progress?.player || {};

  player.gold = character.gold ?? 0;
  player.level = old.level ?? 1;
  player.levelXp = old.levelXp ?? 0;
  if (old.skillPairs) {
    player.skillPairs = player.skillPairs.map(([rank, cap, xp], i) => {
      const [r = rank, c = cap, x = xp] = old.skillPairs[i] || [];
      // A rank gained since creation offers its attribute at the next level-up.
      if (player.levelXp > 0 && r > rank) player.attrMarks[SKILL_ATTRIBUTE[i]] = true;
      return [r, c, x];
    });
  }
  // Current values; a character saved on the death screen wakes up healed.
  for (const [stat, max] of [['hp', 'maxHp'], ['magicka', 'maxMagicka'], ['fatigue', 'maxFatigue']]) {
    if (old[stat] !== undefined) player[stat] = Math.min(old[stat], player[max]);
  }
  if (player.hp <= 0) player.hp = player.maxHp;
  if (old.spellDurations) player.spellDurations = player.spellDurations.map((_, i) => old.spellDurations[i] || 0);
  if (old.readiedSpell) player.readiedSpell = old.readiedSpell;
  player.starFrost = Boolean(old.starFrost);
  player.specialEncounterResolved = Boolean(old.specialEncounterResolved);
  player.warpMark = progress?.mark || null;
  player.inventory = upgradeInventory(character, player.spellDurations[5] > 0);
  player.giftPoints = player.inventory.reduce((sum, e) => sum + giftPointsOf(e.id), 0);

  if (!progress) return { character: player, progress };
  const { player: _, mark, ...world } = progress;
  return { character: player, progress: world };
}

const randomRoll = (n) => 1 + Math.floor(Math.random() * n);

// data: { classStats } from charin.json, needed by the steps that build records,
// and optionally roll(n), for the ones that have to draw a traitor.
export function migrateSaves(data) {
  let version = Number(localStorage.getItem(PREFIX + 'version')) || 0;
  // A save from a newer build is left alone.
  if (version >= SAVE_VERSION) return;
  // A hand-edited version (negative, fractional) starts from the nearest step.
  version = Math.max(0, Math.floor(version));
  for (; version < SAVE_VERSION; version++) MIGRATIONS[version]({ roll: randomRoll, ...data });
  localStorage.setItem(PREFIX + 'version', String(SAVE_VERSION));
}

// A damaged entry reads as missing instead of stopping the game from loading.
function readJson(key) {
  const raw = localStorage.getItem(PREFIX + key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    console.warn(`Ignoring unreadable save entry: ${PREFIX + key}`);
    return null;
  }
}

export function getFlag(name) {
  return localStorage.getItem(PREFIX + name) === '1';
}

export function setFlag(name) {
  localStorage.setItem(PREFIX + name, '1');
}

export function saveCharacter(character) {
  localStorage.setItem(PREFIX + 'character', JSON.stringify(character));
}

export function loadCharacter() {
  const saved = readJson('character');
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
}

// Whether a stored record holds everything the rules read every tick. A
// damaged or hand-edited one would load into a frozen view.
export function isPlayerRecord(record) {
  if (!record || typeof record !== 'object') return false;
  const numbers = ['level', 'gold', 'hp', 'maxHp', 'magicka', 'maxMagicka', 'fatigue', 'maxFatigue'];
  const lists = ['attrs', 'skillPairs', 'spellDurations', 'knownSpellIds', 'inventory'];
  return numbers.every((key) => Number.isFinite(record[key]))
    && lists.every((key) => Array.isArray(record[key]))
    && record.skillPairs.length === 14 && record.skillPairs.every(Array.isArray)
    && record.inventory.every((entry) => Number.isInteger(entry?.id));
}

export function hasSavedGame() {
  // A damaged record counts as no saved game.
  return isPlayerRecord(loadCharacter());
}

// Progress: position, and per level which monsters are
// dead, which chests are opened and what lies on the floor. Layouts are not
// saved: they are regenerated from their seeds and these changes re-applied.
export function saveProgress(state) {
  localStorage.setItem(PREFIX + 'progress', JSON.stringify(state));
}

export function loadProgress() {
  return readJson('progress');
}

export function clearProgress() {
  localStorage.removeItem(PREFIX + 'progress');
}

// The quest state of sim/quest.js, saved as it is.
export function saveQuestState(state) {
  localStorage.setItem(PREFIX + 'quest', JSON.stringify(state));
}

export function loadQuestState() {
  return readJson('quest');
}

// The one manual save: a copy of everything a playthrough stores, apart from
// the autosave that Continue reads.
const SLOT_PARTS = ['character', 'progress', 'quest'];

// Slot 1 is the original's one save, stored under `slot` as it always was; the
// extra slots offered with Original off are `slot2` to `slot5`. They exist only
// from version 4 on, so no migration step touches them yet; a step that
// changes the shape of a slot has to upgrade slot2..slot5 too.
export const SAVE_SLOTS = 5;
const slotKey = (n) => (n === 1 ? 'slot' : `slot${n}`);
const validSlot = (n) => Number.isInteger(n) && n >= 1 && n <= SAVE_SLOTS;

export function writeSaveSlot(n = 1) {
  if (!validSlot(n)) return;
  const slot = Object.fromEntries(SLOT_PARTS.map((part) => [part, readJson(part)]));
  slot.savedAt = Date.now(); // read by the slot picker only
  localStorage.setItem(PREFIX + slotKey(n), JSON.stringify(slot));
}

export function loadSaveSlot(n = 1) {
  return validSlot(n) ? readJson(slotKey(n)) : null;
}

// Puts a manual save back in place of the autosave.
export function restoreSaveSlot(n = 1) {
  const slot = loadSaveSlot(n);
  if (!slot || !slot.character) return false;
  for (const part of SLOT_PARTS) {
    if (slot[part]) localStorage.setItem(PREFIX + part, JSON.stringify(slot[part]));
    else localStorage.removeItem(PREFIX + part);
  }
  return true;
}

// The "Original" setting, on unless switched off. While on, the things this
// port added (sound, difficulty, the map view, minimap sizes, the dungeon
// browser, extra starting gold and so on) are off. Their own preferences are
// kept, and apply again when it is switched off.
export function isOriginal() {
  return localStorage.getItem(PREFIX + 'original') !== '0';
}

export function setOriginal(on) {
  localStorage.setItem(PREFIX + 'original', on ? '1' : '0');
}

// Difficulty setting — not from the original (no such system exists in
// the source), added per request. Scales monster damage dealt to the
// player; 'normal' is a 1.0x no-op matching original behavior exactly.
const DIFFICULTY_MULTIPLIERS = { easy: 0.65, normal: 1.0, hard: 1.5 };

export function saveDifficulty(level) {
  if (!DIFFICULTY_MULTIPLIERS[level]) level = 'normal';
  localStorage.setItem(PREFIX + 'difficulty', level);
}

export function loadDifficulty() {
  const level = localStorage.getItem(PREFIX + 'difficulty');
  return DIFFICULTY_MULTIPLIERS[level] ? level : 'normal';
}

export function difficultyMultiplier(level) {
  return DIFFICULTY_MULTIPLIERS[level] || 1.0;
}

// What the chosen difficulty does right now: nothing while Original is on.
export function damageScale() {
  return isOriginal() ? 1 : difficultyMultiplier(loadDifficulty());
}
