// Real-time melee rules, both directions (docs/spec/realtime.md, section 6).
// Pure: no DOM, storage, timers or Math.random. roll(n) returns 1..n.
// Functions mutate the player and monster passed in and return what happened.
// Skill experience is not applied here: the returned `skillGain` is the skill
// index (or null) that earns 1 experience.
//
// player = {
//   hp, maxHp, fatigue,
//   ailments,                     // bit (id - 1) per ailment
//   skills: [14 x { rank, bonus, attrBonus }],
//       // bonus: second number of the class table pair;
//       // attrBonus: buff component of the governing attribute (default 0)
//   equipped: [6 x { type, value } | null],
//       // slot 0 weapon, slots 1..5 armour; type and value are item columns 1 and 3
//   effects: { [spellEffectId]: remaining },  // non-zero means active
//   tempArmorBonus, increaseHarm, increaseArmor, starFrost,
//   trollThirstMs, glacierCurseMs,            // written on infliction
// }
// monster = { type, hp, marks?: { righteousness, harmArmor, bloodSpirit } }
// row = the 17-number monstersin.json stat row for monster.type

import { spendMelee } from './fatigue.js';

export const ATTACK_COOLDOWN_MS = 500;
export const attackReady = (msSinceLastAttack) => msSinceLastAttack >= ATTACK_COOLDOWN_MS;

const clamp = (v) => Math.min(Math.max(v, 10), 95);
const active = (player, id) => Boolean(player.effects?.[id]);
const hasAilment = (player, id) => Boolean(player.ailments & (1 << (id - 1)));

// 0 miss, 1 weak hit, 2 hit, 3 critical. The first roll is tested against
// `def`, the second against `atk`.
export function rollOutcome(atk, def, roll) {
  const a = roll(100);
  const d = roll(100);
  const defOk = a <= def;
  const atkOk = d <= atk;
  if (atkOk && !defOk) return 3;
  if (defOk && !atkOk) return 0;
  return d >= a ? 2 : 1;
}

export function skillValue(player, index, withAttribute = false) {
  const skill = player.skills[index];
  let v = skill.rank;
  if (withAttribute) v += Math.trunc((skill.attrBonus ?? 0) / 3);
  if (index === 11 && active(player, 3)) v += player.skills[1].rank;
  if (player.fatigue < 7) v -= 1;
  if (player.starFrost) v += 4;
  return v;
}

// Highest-valued of skills 0, 2, 8, 12; the earliest wins a tie.
function bestWeaponSkill(player) {
  let best = 0;
  for (const i of [2, 8, 12]) {
    if (skillValue(player, i) > skillValue(player, best)) best = i;
  }
  return best;
}

function equippedWeaponSkill(player) {
  const weapon = player.equipped[0];
  if (!weapon) return null;
  return { 1: 0, 2: 2, 3: 8 }[Math.abs(weapon.type)] ?? 12;
}

// Skill that earns weapon experience; null when unarmed.
export function weaponSkillIndex(player) {
  return active(player, 6) ? bestWeaponSkill(player) : equippedWeaponSkill(player);
}

export function attackAccuracy(player) {
  const index = active(player, 6) || active(player, 14)
    ? bestWeaponSkill(player) : equippedWeaponSkill(player);
  return index === null ? 20 : player.skills[index].bonus;
}

// The original's Player.d(true): the skill that decides a melee swing. Weapon
// skill with its attribute bonus (plus Alteration under Dragon Combat), never
// the weapon's damage value.
export function attackSkill(player) {
  if (active(player, 14)) return 5 + skillValue(player, 4);
  if (active(player, 6)) return skillValue(player, bestWeaponSkill(player), true);
  const index = equippedWeaponSkill(player);
  let value = index === null ? 0 : skillValue(player, index, true);
  if (active(player, 5)) value += skillValue(player, 1);
  return value;
}

export function weaponDamage(player) {
  let damage;
  if (active(player, 14)) damage = 5 + skillValue(player, 4);
  else if (active(player, 6)) damage = 20 + skillValue(player, 3);
  else damage = player.equipped[0]?.value ?? 0;
  if (active(player, 1)) damage += 10 + skillValue(player, 1);
  if (player.increaseHarm) damage += 25;
  return damage;
}

// Armour skill of the slot 1 item (5 heavy, else 7); null with nothing there.
function armourSkillIndex(player) {
  const item = player.equipped[1];
  if (!item) return null;
  return Math.abs(item.type) === 5 ? 5 : 7;
}

export function armorValue(player) {
  const weights = [0, 4, 2, 2, 1, 1];
  let total = 0;
  for (let slot = 1; slot <= 5; slot++) total += weights[slot] * (player.equipped[slot]?.value ?? 0);
  total = Math.trunc(total / 10);
  if (active(player, 2)) total += 10 + skillValue(player, 1);
  if (active(player, 17)) total += player.tempArmorBonus ?? 0;
  if (player.increaseArmor) total += 15;
  return total;
}

const percentOf = (amount, max) => Math.trunc(amount * max / 100);

// The caller checks the cooldown (attackReady) and that there is a target.
export function playerAttack(player, monster, row, roll) {
  const marks = monster.marks ?? {};
  let diff = Math.min(attackSkill(player) - row[7], row[2]);
  if (active(player, 10)) {
    if (!marks.righteousness) player.effects[10] = 0;
    else diff += marks.righteousness;
  }
  const outcome = rollOutcome(clamp(attackAccuracy(player) + 5 * diff), clamp(row[6] - 5 * diff), roll);
  const result = { outcome, damage: 0, skillGain: null };
  if (outcome === 0) return result;

  let damage = weaponDamage(player);
  let armor = row[8];
  if (active(player, 13)) {
    if (!marks.harmArmor) player.effects[13] = 0;
    else armor -= marks.harmArmor;
  }
  if (outcome === 1) armor *= 2;
  else if (outcome === 3) damage *= 2;
  result.damage = Math.min(monster.hp, percentOf(Math.max(damage - armor, 4), row[14]));
  monster.hp -= result.damage;

  // Blood Spirit's second hit is never saved by the original (the monster is
  // reloaded from storage straight afterwards), so it deals nothing here.
  if (active(player, 7) && !marks.bloodSpirit) player.effects[7] = 0;

  if (outcome >= 2) result.skillGain = weaponSkillIndex(player);
  if (!active(player, 7)) spendMelee(player);
  // Grievous Harm
  if (hasAilment(player, 6)) player.hp -= Math.max(1, percentOf(2, player.maxHp));
  return result;
}

// Sets ailment `id` (1..8). Returns how many random monsters the caller must
// spawn on the level (Snow Mirage).
export function inflictAilment(player, id) {
  player.ailments |= 1 << (id - 1);
  if (id === 4) player.trollThirstMs = 30000;
  if (id === 5) player.glacierCurseMs = 30000;
  return id === 2 ? 3 : 0;
}

// One monster blow. `ailment` is the id inflicted (0 none).
export function monsterAttack(player, row, roll) {
  const index = armourSkillIndex(player);
  const stealth = index === null ? 0 : skillValue(player, index, true);
  const diff = Math.min(stealth - row[4], row[2]);
  const atk = clamp(row[3] - 5 * diff);
  const eva = clamp((index === null ? 20 : player.skills[index].bonus) + 5 * diff);
  const a = roll(100);
  const b = roll(100);
  const monsterOk = a <= atk;
  const playerOk = b <= eva;
  let outcome;
  if (monsterOk && !playerOk) outcome = 3;
  else if (playerOk && !monsterOk) outcome = 0;
  else outcome = a >= b ? 2 : 1;

  const result = { outcome, damage: 0, skillGain: null, ailment: 0, spawnMonsters: 0 };
  if (outcome === 0) return result;

  const defence = armorValue(player) * (outcome === 1 ? 2 : 1);
  result.damage = percentOf(Math.max(row[5] - defence, 4), player.maxHp);
  player.hp = Math.max(player.hp - result.damage, 0);
  // The player's roll succeeded but the blow landed: the ARMOUR skill learns
  // (Player.x() in the original); nothing without body armour.
  if (playerOk) result.skillGain = index;

  if (outcome === 3 && roll(100) <= 30 && row[11] > 0) {
    result.ailment = row[11];
    result.spawnMonsters = inflictAilment(player, row[11]);
  }
  return result;
}

// Troll Thirst: a kill heals 30% of max HP.
export function healOnKill(player) {
  if (!hasAilment(player, 4)) return;
  player.hp = Math.min(player.hp + Math.trunc(3 * player.maxHp / 10), player.maxHp);
}
