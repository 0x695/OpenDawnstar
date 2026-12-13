// The real-time tick: camping, monsters, one player request, death, fatigue,
// timers, ambush waves and popups, in the order of docs/spec/realtime.md,
// section 1.
// Pure: no DOM, storage, timers or Math.random. Time enters as elapsedMs and
// chance as roll(n), which returns 1..n. Not calling step() pauses the game.
//
// requests (all optional) = {
//   camp,      // rest (section 9)
//   act,       // attack the monster ahead, else interact
//   attack, cast, cycle, interact,
//   move,      // 'forward' | 'back' | 'strafeLeft' | 'strafeRight' |
//              // 'turnLeft' | 'turnRight', or 1..4 to face that way and step
// }
// One request is consumed per tick; the rest wait in state.pending.

import {
  FINAL_BOSS_TYPE, ROAMER_TYPE, createCamp, requestCamp, tickAmbushSecond, tickCamp,
} from './camp.js';
import {
  attackReady, healOnKill, playerAttack, weaponSkillIndex,
} from './combat.js';
import { canMove, regenFatigue, spendStep } from './fatigue.js';
import {
  ALWAYS, MESSAGES, clearPopup, createPopup, namedMessage, showMessage, tickPopup,
} from './messages.js';
import { tickMonsters } from './monsterAI.js';
import { computeVisibility } from './visibility.js';
import {
  CAMP_LEVEL, NPC, PORTAL, WALL, levelName, lookAhead, step as worldStep,
} from './world.js';
import {
  castDaedricWeapon, castDamage, castFrenzy, castHeal, castParalyze,
} from '../spells.js';
import { tickSpellDurations } from '../spellEffects.js';
import { gainSkill } from '../skillProgression.js';

export const TICK_MS = 250;
export const SPELL_COOLDOWN_MS = 500;
// The spells that do something so far.
export const CASTABLE_SPELLS = [1, 6, 11, 16, 21];
const SELF_SPELL = 1; // spell column `d`
const PARALYZE_MS_PER_TURN = 1000; // one of the monster's attack periods

// player: the character in play (hp, magicka, fatigue, skillPairs,
// spellDurations, knownSpellIds, ...). equipped: six { type, value } or null.
// spells: spellsin.json. damageScale: the difficulty multiplier.
// inventory: carried item ids (1-based), which resting may shorten.
// ambush: createAmbush() from camp.js while the waves are running, else null.
export function createSim({
  world, player, pos, mark = null, equipped, endurance, spells, damageScale = 1,
  inventory = [], ambush = null,
}) {
  return {
    world, player, pos, mark, equipped, endurance, spells, damageScale,
    inventory, ambush, camp: createCamp(),
    now: 0, popup: createPopup(), pending: {}, dead: false,
    attackAt: -Infinity, castAt: -Infinity, secondMs: 0,
  };
}

export function castableSpells(player) {
  return CASTABLE_SPELLS.filter((id) => player.knownSpellIds.includes(id));
}

export function readiedSpell(player) {
  const known = castableSpells(player);
  return known.includes(player.readiedSpell) ? player.readiedSpell : known[0] ?? null;
}

const turned = (facing, delta) => ((facing - 1 + delta + 4) % 4) + 1;

// The shape sim/combat.js and sim/fatigue.js work on; settle() writes it back.
function fighterOf(state) {
  const p = state.player;
  const effects = {};
  (p.spellDurations || []).forEach((left, i) => { if (left) effects[i + 1] = left; });
  return {
    x: state.pos.x,
    y: state.pos.y,
    hp: p.hp,
    maxHp: p.maxHp,
    fatigue: p.fatigue,
    maxFatigue: p.maxFatigue,
    endurance: state.endurance,
    // Ailments a monster inflicts are not kept: nothing can cure them yet.
    ailments: p.ailments || 0,
    effects,
    increaseHarm: p.increaseHarm,
    increaseArmor: p.increaseArmor,
    starFrost: p.starFrost,
    skills: p.skillPairs.map(([rank, bonus]) => ({ rank, bonus })),
    equipped: state.equipped,
  };
}

function settle(state, fighter) {
  const p = state.player;
  p.hp = fighter.hp;
  p.fatigue = fighter.fatigue;
  for (const [id, left] of Object.entries(fighter.effects)) p.spellDurations[id - 1] = left;
}

function train(state, skill, events) {
  if (skill === null || skill === undefined) return;
  report(state, gainSkill(state.player.skillPairs, skill, 1, state.player), events);
}

function report(state, progress, events) {
  if (progress.charLeveledUp) {
    showMessage(state.popup, namedMessage(`Level ${state.player.level}!`, ALWAYS));
    events.push({ type: 'levelUp' });
  } else if (progress.skillLeveledUp) events.push({ type: 'skillUp' });
}

const statsOf = (state, monster) => state.world.data.monsters[monster.type - 1].stats;

function slay(state, monster, events) {
  monster.hp = 0;
  monster.alive = false;
  const fighter = fighterOf(state);
  healOnKill(fighter);
  settle(state, fighter);
  showMessage(state.popup, MESSAGES.creatureDead);
  events.push({ type: 'monsterDied', monster });
  if (monster.type === ROAMER_TYPE) state.player.specialEncounterResolved = true;
  if (monster.type === FINAL_BOSS_TYPE) events.push({ type: 'victory' });
}

function monsterTick(state, elapsedMs, roll, events) {
  const { world, pos } = state;
  const level = world.level(pos.level);
  const living = level.monsters.filter((m) => m.alive);
  const before = state.now;

  // A paralysed monster neither steps nor winds up.
  for (const m of living) {
    if (m.paralyzedUntil > before) {
      m.moveCooldown = 1;
      m.aiPhase = 1;
      m.stamp = before;
    }
  }

  const fighter = fighterOf(state);
  const clock = {
    now: before,
    player: fighter,
    level: {
      width: level.size,
      height: level.size,
      isOpen: (x, y) => !(level.tiles[x][y] & (WALL | NPC | PORTAL)),
      stairDirs: [1, 2, 3, 4].filter((dir) => world.data.geom[pos.level - 1][dir - 1] >= 0),
      monsters: living,
    },
  };
  const stats = world.data.monsters.map((m) => m.stats);
  const result = tickMonsters(clock, elapsedMs, stats, roll);
  state.now = clock.now;

  // Difficulty scales what the blows take from the player.
  let hp = state.player.hp;
  for (const blow of result.attacks) {
    const damage = blow.damage > 0 ? Math.max(1, Math.round(blow.damage * state.damageScale)) : 0;
    hp = Math.max(hp - damage, 0);
    events.push({ type: 'monsterAttack', monster: blow.monster, outcome: blow.outcome, damage });
  }
  fighter.hp = hp;
  settle(state, fighter);
  for (const blow of result.attacks) train(state, blow.skillGain, events);

  if (result.moved) events.push({ type: 'monsterMoved' });
  if (result.attacked) showMessage(state.popup, MESSAGES.creatureAttacks);
}

function queue(state, requests) {
  const { act, ...rest } = requests;
  for (const [key, value] of Object.entries(rest)) {
    if (value) state.pending[key] = value;
  }
  if (act) {
    const { monster } = lookAhead(state.world, state.pos);
    state.pending[monster ? 'attack' : 'interact'] = true;
  }
}

// Each handler returns whether an action was taken (which stops regeneration).
function startCamp(state, roll) {
  const { world, pos, player } = state;
  const { monster, chest, npc } = lookAhead(world, pos);
  // The camp key does nothing while a chest or a person is directly ahead.
  if (!monster && (chest || npc)) return false;
  const { monsterInView } = computeVisibility(world, pos, { acrossBorders: true });
  const { started, message } = requestCamp(
    state.camp, { player, pos, monsterInView: monsterInView || Boolean(monster) }, roll);
  if (started) clearPopup(state.popup); // so the outcome message is not refused
  else showMessage(state.popup, message);
  return started;
}

// Returns whether the player is still camping.
function campTick(state, elapsedMs, roll, events) {
  const { world, pos, player, inventory } = state;
  const carried = inventory.length;
  player.inventory = inventory;
  const result = tickCamp(state.camp, elapsedMs, { world, pos, player }, roll);
  delete player.inventory;
  if (result.camping) return true;
  if (inventory.length < carried) events.push({ type: 'safeCampingLost' });
  events.push({ type: 'camped', outcome: result.outcome, monsters: result.monsters });
  showMessage(state.popup, result.message);
  return false;
}

// Spell durations and ambush waves. These run while camping too.
function secondTick(state, elapsedMs, roll, events) {
  state.secondMs += elapsedMs;
  if (state.secondMs < 1000) return;
  state.secondMs -= 1000;
  if (tickSpellDurations(state.player).includes(6)) events.push({ type: 'daedricExpired' });
  if (!state.ambush) return;
  // The waves strike Dawnstar wherever the player is.
  const wave = tickAmbushSecond(state.ambush, {
    world: state.world,
    pos: { level: CAMP_LEVEL },
    avoid: state.pos.level === CAMP_LEVEL ? state.pos : null,
  }, roll);
  if (wave.message) showMessage(state.popup, wave.message);
  if (wave.monsters.length) events.push({ type: 'ambush', monsters: wave.monsters });
  if (wave.gameOver) {
    state.dead = true;
    state.pending = {};
    events.push({ type: 'overrun' });
  }
}

function interact(state, events) {
  const { monster, chest, npc } = lookAhead(state.world, state.pos);
  if (!monster && (chest || npc)) events.push({ type: 'interact', chest, npc: chest ? undefined : npc });
  return false;
}

function attack(state, roll, events) {
  const { monster } = lookAhead(state.world, state.pos);
  if (!monster || !attackReady(state.now - state.attackAt)) return false;
  state.attackAt = state.now;

  const fighter = fighterOf(state);
  const result = playerAttack(fighter, monster, statsOf(state, monster), roll);
  const skill = result.outcome >= 2 ? result.skillGain ?? weaponSkillIndex(fighter) : null;
  settle(state, fighter);
  events.push({ type: 'attack', monster, outcome: result.outcome, damage: result.damage });
  train(state, skill, events);
  if (monster.hp <= 0) slay(state, monster, events);
  return true;
}

function cycleSpell(state) {
  const known = castableSpells(state.player);
  if (!known.length) {
    showMessage(state.popup, MESSAGES.noSpells);
    return false;
  }
  const next = known[(known.indexOf(readiedSpell(state.player)) + 1) % known.length];
  state.player.readiedSpell = next;
  showMessage(state.popup, namedMessage(state.spells[next - 1].name, ALWAYS));
  return false;
}

function cast(state, roll, events) {
  const player = state.player;
  const id = readiedSpell(player);
  if (id === null) {
    showMessage(state.popup, MESSAGES.noSpells);
    return false;
  }
  const spell = state.spells[id - 1];
  if (spell.e > player.magicka) {
    showMessage(state.popup, MESSAGES.notEnoughMagicka);
    return false;
  }
  if (state.now - state.castAt < SPELL_COOLDOWN_MS) return false;
  state.castAt = state.now;

  const { monster } = lookAhead(state.world, state.pos);
  if (spell.d !== SELF_SPELL && !monster) {
    showMessage(state.popup, MESSAGES.noMonster);
    return true;
  }

  const skills = player.skillPairs;
  let result;
  let success;
  if (id === 11) {
    result = castDamage(player, monster, statsOf(state, monster), skills, spell, roll);
    success = result.hit;
  } else if (id === 16) {
    const held = monster.paralyzedTurns || 0;
    result = castParalyze(player, monster, statsOf(state, monster), skills, spell, roll);
    success = result.turns > 0;
    monster.paralyzedTurns = held; // real time counts it in milliseconds instead
    if (success) monster.paralyzedUntil = state.now + result.turns * PARALYZE_MS_PER_TURN;
  } else if (id === 21) {
    result = castHeal(player, skills, spell, roll);
    success = result.healed > 0;
  } else if (id === 1) {
    result = castFrenzy(player, skills, spell, roll);
    success = result.buffed;
  } else {
    result = castDaedricWeapon(player, skills, spell, roll);
    success = result.grantItem;
    if (success) events.push({ type: 'daedricConjured' });
  }
  events.push({ type: 'cast', spellId: id, success, offensive: spell.d !== SELF_SPELL });
  report(state, result, events);
  if (monster && monster.hp <= 0) slay(state, monster, events);
  return true;
}

function arrive(state, result, events) {
  const from = state.pos.level;
  if (result.kind === 'portal') state.mark = result.mark;
  state.pos = result.pos;
  const fighter = fighterOf(state);
  spendStep(fighter);
  settle(state, fighter);
  const changedLevel = from !== result.pos.level;
  if (changedLevel) showMessage(state.popup, namedMessage(levelName(result.pos.level)));
  events.push({ type: 'moved', changedLevel, portal: result.kind === 'portal' });
}

function move(state, request, events) {
  // At no fatigue every movement is refused, turning included.
  if (!canMove(state.player)) return true;
  const { facing } = state.pos;

  if (request === 'turnLeft' || request === 'turnRight') {
    state.pos = { ...state.pos, facing: turned(facing, request === 'turnLeft' ? -1 : 1) };
    events.push({ type: 'moved', changedLevel: false, portal: false });
    return true;
  }

  if (request === 'strafeLeft' || request === 'strafeRight') {
    // The original turns, steps and turns back, all in one tick.
    const dir = turned(facing, request === 'strafeLeft' ? -1 : 1);
    const result = worldStep(state.world, state.pos, dir, true);
    if (result.kind !== 'move' && result.kind !== 'portal') return true;
    arrive(state, result, events);
    // Original quirk: a step that spends the last fatigue leaves no turn back.
    if (result.kind === 'move' && !canMove(state.player)) state.pos = { ...state.pos, facing: dir };
    return true;
  }

  const back = request === 'back';
  if (typeof request === 'number') state.pos = { ...state.pos, facing: request };
  const dir = back ? turned(state.pos.facing, 2) : state.pos.facing;
  const result = worldStep(state.world, state.pos, dir, back);
  if (result.kind === 'move' || result.kind === 'portal') arrive(state, result, events);
  else {
    // Walking into a chest or a person opens it.
    if (result.kind === 'chest' || result.kind === 'npc') {
      events.push({ type: 'interact', chest: result.chest, npc: result.npc });
    }
    if (typeof request === 'number') events.push({ type: 'moved', changedLevel: false, portal: false });
  }
  return true;
}

function takeRequest(state, roll, events) {
  const { pending } = state;
  const take = (key) => {
    const value = pending[key];
    delete pending[key];
    return value;
  };
  if (take('camp')) return startCamp(state, roll);
  if (take('interact')) return interact(state, events);
  if (take('cast')) return cast(state, roll, events);
  if (take('cycle')) return cycleSpell(state);
  if (take('attack')) return attack(state, roll, events);
  const request = take('move');
  return request ? move(state, request, events) : false;
}

// Advances the game by one tick and returns what happened, in order:
//   moved { changedLevel, portal }   the player stepped or turned
//   monsterMoved
//   monsterAttack { monster, outcome, damage }   outcome 0 is a miss
//   attack { monster, outcome, damage }
//   cast { spellId, success, offensive }
//   monsterDied { monster }
//   interact { chest } or { npc }    the caller opens that screen
//   daedricConjured, daedricExpired  the caller adds or removes the blade
//   skillUp, levelUp
//   camped { outcome, monsters }     rest ended: 'complete' or 'disturbed'
//   safeCampingLost                  the caller removes one Camp Ward
//   ambush { monsters }              a wave arrived
//   victory                          the final boss died
//   overrun                          too many attackers; nothing more happens
//   death                            nothing more happens after this
export function step(state, requests, elapsedMs, roll) {
  const events = [];
  if (state.dead) return events;

  let rested = false;
  if (state.camp.mode) {
    if (campTick(state, elapsedMs, roll, events)) {
      queue(state, requests);
      delete state.pending.camp;
      secondTick(state, elapsedMs, roll, events);
      tickPopup(state.popup, elapsedMs);
      return events;
    }
    rested = true;
  }

  monsterTick(state, elapsedMs, roll, events);
  queue(state, requests);
  // A move queued during the rest waits one more tick.
  const heldMove = rested ? state.pending.move : undefined;
  if (heldMove) delete state.pending.move;
  const acted = takeRequest(state, roll, events);
  if (heldMove) state.pending.move = heldMove;

  if (state.player.hp <= 0) {
    state.dead = true;
    state.pending = {};
    clearPopup(state.popup);
    events.push({ type: 'death' });
    return events;
  }

  const fighter = fighterOf(state);
  regenFatigue(fighter, elapsedMs, acted);
  settle(state, fighter);

  secondTick(state, elapsedMs, roll, events);
  if (state.dead) return events;

  tickPopup(state.popup, elapsedMs);
  // The name of whoever is ahead comes back whenever the popup is free.
  if (!state.popup.lines && !state.camp.mode) {
    const { monster, npc } = lookAhead(state.world, state.pos);
    const ahead = monster ?? npc;
    if (ahead) showMessage(state.popup, namedMessage(ahead.name));
  }
  return events;
}
