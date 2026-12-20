// Ailments and timed spell effects (docs/spec/character.md, sections 3 and 4;
// docs/spec/realtime.md, section 11).
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
// Functions mutate the player passed in (shape: docs/spec/state.md).

import { SKILL_ATTRIBUTE } from './advance.js';
import { cureRandomAilment, removeDaedricWeapon } from './inventory.js';

// Infliction on a monster critical is part of combat.monsterAttack(), which
// calls inflictAilment(). It returns how many random monsters to spawn
// (3 for Snow Mirage). healOnKill() is Troll Thirst's on-kill heal.
export { inflictAilment, healOnKill } from './combat.js';
// Cures one active ailment at random: its id, or null with none active.
export { cureRandomAilment };

export const AILMENT = Object.freeze({
  FROST_LIMBS: 1,   // fatigue costs x3 (fatigue.js)
  SNOW_MIRAGE: 2,   // spawns 3 monsters when inflicted
  BLIND: 3,         // nothing drawn (isBlind)
  TROLL_THIRST: 4,  // drains HP every second; a kill heals
  GLACIER_CURSE: 5, // magicka fills up and backfires
  GRIEVOUS_HARM: 6, // each hit and cast costs HP
  TERRIFIED: 7,     // no effect in the original
  WINTER_WORN: 8,   // poorer rest (camp.js)
});

export const AILMENT_NAMES = [
  'Frost Limbs', 'Snow Mirage', 'Blind', 'Troll Thirst',
  'Glacier Curse', 'Grievous Harm', 'Terrified', 'Winter Worn',
];

export const EFFECT_DAEDRIC = 6;
const EFFECT_DEFT_SECURITY = 3;
const EFFECT_RAISE_ATTRIBUTE = 23;

const bit = (id) => 1 << (id - 1);

export const hasAilment = (player, id) => Boolean(player.ailments & bit(id));
export const activeAilments = (player) =>
  [1, 2, 3, 4, 5, 6, 7, 8].filter((id) => hasAilment(player, id));

// Renderer: no walls, floor, minimap or compass.
export const isBlind = (player) => hasAilment(player, AILMENT.BLIND);
// Renderer: flat red ceiling.
export const isThirsting = (player) => hasAilment(player, AILMENT.TROLL_THIRST);

// -1: until cleared. -2: once combat has started. >0: seconds left.
// Anything else, -4 included, is inactive.
export function isEffectActive(player, id) {
  const left = player.spellDurations[id - 1];
  if (left === -1) return true;
  if (left === -2) return Boolean(player.combatStarted);
  return left > 0;
}

// { [effectId]: duration } of the active effects: the `effects` object of
// combat.js's player shape.
export function activeEffects(player) {
  const effects = {};
  player.spellDurations.forEach((left, i) => {
    if (isEffectActive(player, i + 1)) effects[i + 1] = left;
  });
  return effects;
}

// Call for every melee attack the player makes, hit or miss, BEFORE rolling
// it. Stays set until death or a new game.
export function noteAttack(player) {
  player.combatStarted = true;
}

// Same rule as combat.skillValue, on the state.md player.
export function playerSkillValue(player, index, withAttribute = false) {
  let v = player.skillPairs[index][0];
  if (withAttribute) v += Math.trunc((player.attrBonus?.[SKILL_ATTRIBUTE[index]] ?? 0) / 3);
  if (index === 11 && isEffectActive(player, EFFECT_DEFT_SECURITY)) v += player.skillPairs[1][0];
  if (player.fatigue < 7) v -= 1;
  if (player.starFrost) v += 4;
  return v;
}

// Raise Attribute (effect 23) does not touch attributes: while active, current
// HP, magicka and fatigue READ higher by the Restoration value, up to the
// maximum. The original reads these for the bars, the status screen, the death
// check and the "enough magicka" check.
function effective(player, stat, max) {
  if (!isEffectActive(player, EFFECT_RAISE_ATTRIBUTE)) return player[stat];
  return Math.min(player[stat] + playerSkillValue(player, 10), player[max]);
}
export const effectiveHp = (player) => effective(player, 'hp', 'maxHp');
export const effectiveMagicka = (player) => effective(player, 'magicka', 'maxMagicka');
export const effectiveFatigue = (player) => effective(player, 'fatigue', 'maxFatigue');

const hurt = (player, amount) => { player.hp = Math.max(player.hp - amount, 0); };

// Once per landed player hit and once per cast. combat.playerAttack already
// does its own. Returns the HP lost.
export function grievousHarm(player) {
  if (!hasAilment(player, AILMENT.GRIEVOUS_HARM)) return 0;
  const loss = Math.max(1, Math.trunc(2 * player.maxHp / 100));
  hurt(player, loss);
  return loss;
}

// Troll Thirst and Glacier Curse wear off after 30 s (GameCanvas.e in the
// original); the other ailments stay until cured. The drains happen here too.
// A save from before the timers existed starts the count when it next ticks.
function tickAilments(player) {
  if (hasAilment(player, AILMENT.TROLL_THIRST)) {
    hurt(player, Math.trunc(2 * player.maxHp / 100));
    player.trollThirstMs = (player.trollThirstMs ?? 30000) - 1000;
    if (player.trollThirstMs < 0) player.ailments &= ~(1 << (AILMENT.TROLL_THIRST - 1));
  }
  if (hasAilment(player, AILMENT.GLACIER_CURSE)) {
    const tenth = Math.trunc(player.maxMagicka / 10);
    player.magicka += tenth;
    if (player.magicka >= player.maxMagicka) {
      player.magicka = 0;
      hurt(player, tenth);
    }
    player.glacierCurseMs = (player.glacierCurseMs ?? 30000) - 1000;
    if (player.glacierCurseMs < 0) player.ailments &= ~(1 << (AILMENT.GLACIER_CURSE - 1));
  }
}

// Once per real second while not paused, camping and death included.
// Returns { expired: [effect ids], daedricRemoved }; the inventory is already
// updated when daedricRemoved is true.
export function tickSecond(player) {
  tickAilments(player);
  const result = { expired: [], daedricRemoved: false };
  player.spellDurations.forEach((left, i) => {
    if (left <= 0) return;
    player.spellDurations[i] = left - 1;
    if (left > 1) return;
    result.expired.push(i + 1);
    if (i + 1 === EFFECT_DAEDRIC) result.daedricRemoved = Boolean(removeDaedricWeapon(player));
  });
  return result;
}

export function cureAllAilments(player) {
  player.ailments = 0;
}

// Death: ailments, effects, buffs and the StarFrost bonus all go.
export function clearEffectsOnDeath(player) {
  player.ailments = 0;
  player.spellDurations.fill(0);
  player.combatStarted = false;
  player.increaseHarm = false;
  player.increaseArmor = false;
  player.safeCamp = false;
  player.starFrost = false;
}
