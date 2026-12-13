// Spells: casting, learning, readying (docs/spec/character.md, section 2).
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
// Functions mutate the player and monster passed in (shape: docs/spec/state.md;
// monster = { type, hp, marks? }, row = its 17 monstersin.json stats).
// `spells` is spellsin.json (h skill, e cost, f duration, d target, j, g),
// `items` is itemsin.json.
//
// Several spells do nothing in the original: they write a value that is never
// saved or never read. They stay that way here, and still cost magicka,
// fatigue and train the skill.

import { gainSkillExp } from './advance.js';
import { playerAttack, rollOutcome } from './combat.js';
import {
  activeEffects, cureRandomAilment, effectiveMagicka, grievousHarm,
  noteAttack, playerSkillValue,
} from './effects.js';
import { spendCast } from './fatigue.js';
import { equippedGear, grantDaedricWeapon } from './inventory.js';

// Learning from a scroll: canLearn(player, slot, items, spells) and
// learn(player, slot, items, spells), which returns the spell id or null,
// consumes the scroll and leaves the readied spell alone.
export { canLearn, learnSpell as learn } from './inventory.js';

export const SPELL_COUNT = 25;
export const SPELL_COOLDOWN_MS = 500;
const OFFENSIVE = 2; // spell column `d`
const UNDEAD_TYPES = [6, 7, 8];
// Skill index -> the spell a new character with that skill starts with.
const STARTING_SPELLS = [[1, 1], [3, 6], [4, 11], [6, 16], [10, 21]];

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const clampP = (v) => clamp(v, 10, 95);

export const isSpellId = (id) => Number.isInteger(id) && id >= 1 && id <= SPELL_COUNT;
export const isOffensive = (spell) => spell.d === OFFENSIVE;

// ---- Knowing and readying --------------------------------------------------

export function startingSpells(skillPairs) {
  const knownSpellIds = STARTING_SPELLS
    .filter(([skill]) => skillPairs[skill][0] > 0)
    .map(([, id]) => id);
  return { knownSpellIds, readiedSpell: knownSpellIds[0] ?? null };
}

export function readySpell(player, id) {
  if (!player.knownSpellIds.includes(id)) return false;
  player.readiedSpell = id;
  return true;
}

// Readies the next known spell in id order, wrapping; the first one if the
// readied spell is not valid. Returns its id, or null with no spells.
export function cycleSpell(player) {
  const known = [...player.knownSpellIds].sort((a, b) => a - b);
  if (!known.length) return null;
  const next = isSpellId(player.readiedSpell)
    ? known.find((id) => id > player.readiedSpell) ?? known[0]
    : known[0];
  player.readiedSpell = next;
  return next;
}

// ---- Casting ---------------------------------------------------------------

// Why a cast is refused before the cooldown is looked at: 'noSpell',
// 'noMagicka' or null.
export function castRefusal(player, id, spells) {
  if (!isSpellId(id)) return 'noSpell';
  return spells[id - 1].e > effectiveMagicka(player) ? 'noMagicka' : null;
}

function selfRoll(player, spell, roll) {
  const diff = playerSkillValue(player, spell.h, true) - spell.g;
  const bonus = player.skillPairs[spell.h][1];
  return rollOutcome(clampP(bonus + 5 * diff), clampP(spell.j - 5 * diff), roll);
}

function monsterRoll(player, spell, row, roll) {
  const diff = Math.min(playerSkillValue(player, spell.h, true) - (row[10] & 0xFF), row[2] & 0xFF);
  const bonus = player.skillPairs[spell.h][1];
  return rollOutcome(clampP(bonus + 5 * diff), clampP((row[9] & 0xFF) - 5 * diff), roll);
}

function spendMagicka(player, cost, outcome) {
  const spent = outcome === 0 ? 3 * cost : outcome === 1 ? Math.trunc(3 * cost / 2) : cost;
  player.magicka = Math.max(player.magicka - spent, 0);
}

function train(player, skill, result) {
  const progress = gainSkillExp(player, skill, 1);
  result.skillUps += progress.skillUps;
  result.levelUp ||= progress.levelUp;
}

// Spell damage against a monster's armour, as a percentage of its max HP.
const spellDamage = (amount, row) =>
  Math.trunc(Math.max(amount - (row[8] & 0xFF), 4) * (row[14] & 0xFF) / 100);

// Doom Hammer: an ordinary melee attack with effect 14 on for its duration.
function doomHammer(player, monster, row, items, roll, result) {
  player.spellDurations[13] = -1;
  noteAttack(player);
  const fighter = {
    hp: player.hp,
    maxHp: player.maxHp,
    fatigue: player.fatigue,
    ailments: player.ailments,
    effects: activeEffects(player),
    increaseHarm: player.increaseHarm,
    increaseArmor: player.increaseArmor,
    starFrost: player.starFrost,
    skills: player.skillPairs.map(([rank, bonus]) => ({ rank, bonus })),
    equipped: equippedGear(player, items),
  };
  const attack = playerAttack(fighter, monster, row, roll);
  player.hp = Math.max(fighter.hp, 0);
  player.fatigue = fighter.fatigue;
  // The attack may have dropped Righteousness or Harm Armor.
  for (const [id, left] of Object.entries(fighter.effects)) player.spellDurations[id - 1] = left;
  player.spellDurations[13] = 0;
  train(player, attack.skillGain, result);
  result.attack = { outcome: attack.outcome, damage: attack.damage };
  result.damage = attack.damage;
}

const mark = (monster, name, value) => { (monster.marks ??= {})[name] = value; };

// Each handler runs whatever the outcome, a miss (0) included.
// c = { player, spell, id, mult, monster, row, items, roll, result }
const setTimer = ({ player, spell, id, mult }) => { player.spellDurations[id - 1] = spell.f * mult; };
const flag = (value) => ({ player, id }) => { player.spellDurations[id - 1] = value; };
const nothing = () => {};

const EFFECTS = {
  1: setTimer, // Frenzy: +weapon damage (combat.weaponDamage)
  2: setTimer, // Shield: +armour (combat.armorValue)
  3: setTimer, // Deft Security: nothing in the game uses the Security skill
  // Weakness: NO-OP, the saved mark is never read.
  4: ({ monster }) => mark(monster, 'weakness', -2),
  // Dragon Combat: NO-OP, it raises a value the attack roll does not use.
  5: setTimer,
  6: (c) => { // Daedric Weapon: the timer starts only if the blade fits
    if (!grantDaedricWeapon(c.player, c.items)) return;
    setTimer(c);
    c.result.conjured = true;
  },
  // Blood Spirit: NO-OP, the mark is not saved and no timer is set.
  7: nothing,
  8: ({ player, row, result }) => { // Absorb
    const v = playerSkillValue(player, 3);
    // Damage is computed but NOT SAVED to the monster.
    result.unsavedDamage = 12 + 2 * v;
    player.fatigue = Math.min(player.fatigue + v, player.maxFatigue);
    player.hp = Math.min(player.hp + v, player.maxHp);
    player.magicka = Math.min(player.magicka + 12, player.maxMagicka);
  },
  // Dead to Dust: NO-OP, the damage to undead is not saved.
  9: ({ monster, row, mult, result }) => {
    if (UNDEAD_TYPES.includes(monster.type)) result.unsavedDamage = spellDamage(60 * mult, row);
  },
  // Righteousness: NO-OP, the monster mark is not saved, so the next attack
  // finds none and drops the effect.
  10: flag(-2),
  11: ({ player, monster, row, mult, result }) => { // Damage
    const dealt = spellDamage((25 + playerSkillValue(player, 4)) * mult, row);
    result.damage = Math.min(monster.hp, dealt);
    monster.hp -= result.damage;
  },
  // Feeble Blade: NO-OP, the saved mark is never read.
  12: (c) => {
    flag(-2)(c);
    mark(c.monster, 'feebleBlade', Math.min(c.mult * (10 + playerSkillValue(c.player, 4)), 255));
  },
  13: (c) => { // Harm Armor: read back as a signed byte
    flag(-2)(c);
    const value = Math.min(c.mult * (10 + playerSkillValue(c.player, 4)), 255);
    mark(c.monster, 'harmArmor', value > 127 ? value - 256 : value);
  },
  14: ({ player, monster, row, items, roll, result }) =>
    doomHammer(player, monster, row, items, roll, result),
  // Drain: NO-OP, the saved mark is never read.
  15: (c) => {
    flag(-2)(c);
    mark(c.monster, 'drain', 1);
  },
  // Paralyze: NO-OP, a player timer and an unsaved mark that nothing reads.
  16: ({ player, row, id, mult }) => {
    const turns = 10 - (row[10] & 0xFF);
    if (turns > 0) player.spellDurations[id - 1] = turns * mult;
  },
  // Sanctuary: NO-OP, it is a self spell and the self cast has no case for it.
  17: nothing,
  18: flag(-2), // Blind: NO-OP, the mark is not saved
  19: flag(-2), // Fear: NO-OP, the mark is not saved
  // Death Howl: NO-OP, the damage is not saved.
  20: ({ row, mult, result }) => {
    result.unsavedDamage = spellDamage((80 - 5 * (row[10] & 0xFF)) * mult, row);
  },
  21: ({ player, mult }) => { // Heal Wound
    player.hp = Math.min(player.hp + mult * (6 + playerSkillValue(player, 10)), player.maxHp);
  },
  22: nothing, // Disarm Trap: NO-OP, there are no traps
  23: flag(-2), // Raise Attribute (effects.effectiveHp and friends)
  24: flag(-4), // Camp Magicka: NO-OP, -4 never counts as active
  25: ({ player, mult, roll, result }) => { // Remove Ailment
    for (let i = 0; i < mult; i++) {
      const cured = cureRandomAilment(player, roll);
      if (cured) result.cured.push(cured);
    }
  },
};

// The caller checks castRefusal() and then the cooldown; this assumes both
// passed (it refuses again on magicka, spending nothing).
// ctx = { spells, items, monster, row }: monster and row only for an offensive
// spell with a monster ahead, items for spells 6 and 14.
//
// Returns { cast: false, reason: 'noSpell' | 'noMagicka' | 'noMonster' }, where
// 'noMonster' still restarts the cooldown and counts as an action, or
// { cast: true, spellId, offensive, outcome, multiplier,
//   damage,          // HP actually taken off the monster
//   unsavedDamage,   // computed but lost, as in the original
//   killed, skillUps, levelUp, conjured, cured: [ailment ids],
//   attack }         // Doom Hammer only: { outcome, damage }
export function castSpell(player, id, ctx, roll) {
  const refusal = castRefusal(player, id, ctx.spells);
  if (refusal) return { cast: false, reason: refusal };
  const spell = ctx.spells[id - 1];
  const offensive = isOffensive(spell);
  const monster = offensive ? ctx.monster : null;
  if (offensive && !monster) return { cast: false, reason: 'noMonster' };

  const outcome = offensive
    ? monsterRoll(player, spell, ctx.row, roll)
    : selfRoll(player, spell, roll);
  const multiplier = outcome === 3 ? 2 : 1;
  const result = {
    cast: true, spellId: id, offensive, outcome, multiplier,
    damage: 0, unsavedDamage: 0, killed: false, skillUps: 0, levelUp: false,
    conjured: false, cured: [], attack: null,
  };

  // Magicka and experience come first, so effects see a rank gained here.
  spendMagicka(player, spell.e, outcome);
  if (outcome >= 2) train(player, spell.h, result);

  EFFECTS[id]({
    player, spell, id, mult: multiplier, monster, row: ctx.row, items: ctx.items, roll, result,
  });

  spendCast(player);
  grievousHarm(player);
  result.killed = Boolean(monster) && monster.hp <= 0;
  return result;
}
