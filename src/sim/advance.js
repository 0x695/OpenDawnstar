// Character advancement: skill experience, level experience, level-up and the
// derived maxima (docs/spec/character.md, sections 1 and 4).
// Pure: no DOM, storage, timers or Math.random. Functions mutate the player
// passed in, whose shape is in docs/spec/state.md.

export const SKILL_COUNT = 14;
export const ATTRIBUTE_COUNT = 8;
export const LEVEL_UP_POINTS = [3, 2, 1];
export const SKILL_XP_PER_RANK = 10; // a rank is gained once xp is ABOVE this
export const LEVEL_XP_PER_LEVEL = 10;

// Governing attribute of each skill: charin.json `skillBase` / 2.
// (character.md lists SPD for Light Armor; the data says AGI.)
export const SKILL_ATTRIBUTE = [0, 1, 0, 1, 2, 5, 6, 3, 0, 1, 1, 1, 4, 6];

const STR = 0;
const INT = 1;
const WIL = 2;
const AGI = 3;
const END = 5;

// From the base attributes only; effect bonuses do not count.
export function derivedMaxima(attrs, magickaFactor) {
  return {
    maxHp: Math.trunc((attrs[STR] + attrs[END]) / 2),
    maxMagicka: Math.trunc(magickaFactor * attrs[INT] / 4),
    maxFatigue: attrs[STR] + attrs[WIL] + attrs[AGI] + attrs[END],
  };
}

// Current values are left alone: nothing heals.
export function recalcMaxima(player) {
  return Object.assign(player, derivedMaxima(player.attrs, player.magickaFactor));
}

// The stat part of a new character, from one charin.json `classStats` row.
// Name, gold, inventory and spells (magic.startingSpells) are the caller's.
export function createStats(row) {
  const attrs = row.slice(2, 10);
  const magickaFactor = row[10];
  const maxima = derivedMaxima(attrs, magickaFactor);
  return {
    classIndex: row[0],
    raceIndex: row[1],
    level: 1,
    levelXp: 0,
    levelUpPending: false,
    attrs,
    attrBonus: new Array(ATTRIBUTE_COUNT).fill(0),
    attrMarks: new Array(ATTRIBUTE_COUNT).fill(false),
    magickaFactor,
    ...maxima,
    hp: maxima.maxHp,
    magicka: maxima.maxMagicka,
    fatigue: maxima.maxFatigue,
    skillPairs: Array.from({ length: SKILL_COUNT }, (_, i) => [row[13 + 2 * i], row[14 + 2 * i], 0]),
  };
}

// Returns { skillUps, levelUp }. An index outside 0..13 (unarmed) does nothing.
// levelUp is true only on the gain that makes a level-up pending.
export function gainSkillExp(player, skillIndex, amount = 1) {
  const result = { skillUps: 0, levelUp: false };
  if (!Number.isInteger(skillIndex) || skillIndex < 0 || skillIndex >= SKILL_COUNT) return result;
  const skill = player.skillPairs[skillIndex];
  skill[2] = (skill[2] ?? 0) + amount;
  while (skill[2] > SKILL_XP_PER_RANK) {
    skill[2] -= SKILL_XP_PER_RANK;
    skill[0] += 1;
    player.attrMarks[SKILL_ATTRIBUTE[skillIndex]] = true;
    player.levelXp += 1;
    result.skillUps += 1;
  }
  // Checked even without a rank-up: an Experience Rune raises levelXp alone.
  if (player.levelXp >= LEVEL_XP_PER_LEVEL && !player.levelUpPending) {
    player.level += 1;
    player.levelUpPending = true;
    result.levelUp = true;
  }
  return result;
}

// Attribute indices offered at the level-up screen. With none marked (only
// possible through Experience Runes) all eight are offered, so that the screen
// cannot get stuck.
export function levelUpChoices(player) {
  const all = Array.from({ length: ATTRIBUTE_COUNT }, (_, i) => i);
  const marked = all.filter((i) => player.attrMarks[i]);
  return marked.length ? marked : all;
}

// picks: three attribute indices, getting +3, +2 and +1; repeats allowed.
// Returns null (and changes nothing) if not pending or a pick is not offered,
// else { championReset: true }: the caller resets champion first visits, aid
// rewards, quest states and interaction counts.
export function applyLevelUp(player, picks) {
  if (!player.levelUpPending || picks?.length !== LEVEL_UP_POINTS.length) return null;
  const offered = levelUpChoices(player);
  if (!picks.every((i) => offered.includes(i))) return null;
  picks.forEach((attr, n) => { player.attrs[attr] += LEVEL_UP_POINTS[n]; });
  recalcMaxima(player);
  player.attrMarks.fill(false);
  player.levelXp -= LEVEL_XP_PER_LEVEL;
  player.levelUpPending = false;
  return { championReset: true };
}
