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

import { SKILL_ATTRIBUTE, gainSkillExp } from './advance.js';
import {
  createCamp, removeRoamer, requestCamp, spawnMonsterNear, tickCamp,
} from './camp.js';
import { attackReady, playerAttack } from './combat.js';
import {
  activeEffects, clearEffectsOnDeath, effectiveHp, healOnKill, noteAttack, tickSecond,
} from './effects.js';
import { canMove, regenFatigue, spendStep } from './fatigue.js';
import { equippedGear, removeDaedricWeapon, stripOnDeath, useItem } from './inventory.js';
import { monsterDrop, openChest, pickUpBag } from './loot.js';
import { SPELL_COOLDOWN_MS, castRefusal, castSpell, cycleSpell, isOffensive } from './magic.js';
import {
  ALWAYS, MESSAGES, clearPopup, createPopup, namedMessage, showMessage, tickPopup,
} from './messages.js';
import { tickMonsters } from './monsterAI.js';
import { createQuest, monsterKilled, onPlayerStepped, tickSiege } from './quest.js';
import { computeVisibility } from './visibility.js';
import {
  CAMP_LEVEL, NPC, PORTAL, RETURN_POINT, WALL, levelName, lookAhead, step as worldStep,
} from './world.js';

export const TICK_MS = 250;
const END = 5; // attribute index

// player: the record of docs/spec/state.md; everything about the character is
// read from and written to it. quest: the state of quest.js, which holds the
// siege and the ending. damageScale: the difficulty multiplier.
export function createSim({
  world, player, pos, quest = createQuest(null, { traitor: 0 }), damageScale = 1,
}) {
  return {
    world, player, pos, quest, damageScale, camp: createCamp(),
    now: 0, popup: createPopup(), pending: {}, dead: false,
    attackAt: -Infinity, castAt: -Infinity, secondMs: 0,
  };
}

// The spell a cast would use: the readied one, else the first one known.
export function readiedSpell(player) {
  if (player.knownSpellIds.includes(player.readiedSpell)) return player.readiedSpell;
  return player.knownSpellIds.length ? Math.min(...player.knownSpellIds) : null;
}

const turned = (facing, delta) => ((facing - 1 + delta + 4) % 4) + 1;

// The shape sim/combat.js works on; settle() writes it back.
function fighterOf(state) {
  const p = state.player;
  return {
    x: state.pos.x,
    y: state.pos.y,
    hp: p.hp,
    maxHp: p.maxHp,
    fatigue: p.fatigue,
    maxFatigue: p.maxFatigue,
    endurance: p.attrs[END],
    enduranceBonus: p.attrBonus[END],
    ailments: p.ailments,
    effects: activeEffects(p),
    increaseHarm: p.increaseHarm,
    increaseArmor: p.increaseArmor,
    starFrost: p.starFrost,
    skills: p.skillPairs.map(([rank, bonus], i) => (
      { rank, bonus, attrBonus: p.attrBonus[SKILL_ATTRIBUTE[i]] })),
    equipped: equippedGear(p, state.world.data.items),
  };
}

function settle(state, fighter) {
  const p = state.player;
  p.hp = Math.max(fighter.hp, 0);
  p.fatigue = fighter.fatigue;
  p.ailments = fighter.ailments;
  // A blow can drop an effect (Righteousness, Harm Armor, Blood Spirit).
  for (const [id, left] of Object.entries(fighter.effects)) {
    if (!left) p.spellDurations[id - 1] = 0;
  }
}

function train(state, skill, events) {
  if (skill === null || skill === undefined) return;
  if (gainSkillExp(state.player, skill, 1).skillUps) events.push({ type: 'skillUp' });
}

const statsOf = (state, monster) => state.world.data.monsters[monster.type - 1].stats;

// levelId: the level the monster stands on, which may be across a border.
function slay(state, monster, levelId, roll, events) {
  monster.hp = 0;
  monster.alive = false;
  healOnKill(state.player);
  monsterDrop(state.world, levelId, monster, roll);
  showMessage(state.popup, MESSAGES.creatureDead);
  events.push({ type: 'monsterDied', monster });
  if (monsterKilled(state.quest, state.player, monster.type) === 'victory') events.push({ type: 'victory' });
}

function monsterTick(state, elapsedMs, roll, events) {
  const { world, pos } = state;
  const level = world.level(pos.level);
  const fighter = fighterOf(state);
  const clock = {
    now: state.now,
    player: fighter,
    level: {
      width: level.size,
      height: level.size,
      isOpen: (x, y) => !(level.tiles[x][y] & (WALL | NPC | PORTAL)),
      // The level's own openings (geom columns 4 and 5), not its neighbours.
      stairDirs: world.data.geom[pos.level - 1].slice(4, 6).filter((dir) => dir >= 1 && dir <= 4),
      monsters: level.monsters.filter((m) => m.alive),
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
    events.push({
      type: 'monsterAttack', monster: blow.monster, outcome: blow.outcome, damage, ailment: blow.ailment,
    });
  }
  fighter.hp = hp;
  settle(state, fighter);
  for (const blow of result.attacks) train(state, blow.skillGain, events);

  // Snow Mirage.
  const spawned = [];
  for (let i = 0; i < result.spawnMonsters; i++) {
    const monster = spawnMonsterNear(world, pos, null, roll);
    if (monster) spawned.push(monster);
  }
  if (spawned.length) events.push({ type: 'spawned', monsters: spawned });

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
  const { world, pos, player } = state;
  const carried = player.inventory.length;
  const result = tickCamp(state.camp, elapsedMs, { world, pos, player }, roll);
  if (result.camping) return true;
  if (player.inventory.length < carried) events.push({ type: 'safeCampingLost' });
  events.push({ type: 'camped', outcome: result.outcome, monsters: result.monsters });
  showMessage(state.popup, result.message);
  return false;
}

// Spell durations, ailment damage and ambush waves. These run while camping too.
function secondTick(state, elapsedMs, roll, events) {
  state.secondMs += elapsedMs;
  if (state.secondMs < 1000) return;
  state.secondMs -= 1000;
  const { player } = state;
  const { hp, magicka } = player;
  const { expired } = tickSecond(player);
  if (player.hp !== hp || player.magicka !== magicka) events.push({ type: 'drained' });
  if (expired.length) events.push({ type: 'expired', effects: expired });
  siegeSecond(state, roll, events);
}

// One second of the siege. The waves arrive wherever the player is.
function siegeSecond(state, roll, events) {
  const wave = tickSiege(state.quest, { world: state.world, pos: state.pos }, roll);
  if (wave.message) showMessage(state.popup, wave.message);
  if (wave.monsters.length) events.push({ type: 'ambush', monsters: wave.monsters });
  if (wave.gameOver) {
    state.dead = true;
    state.pending = {};
    events.push({ type: 'overrun' });
  }
}

// Time spent on the death screen: nothing moves, but the siege goes on.
export function waitDead(state, elapsedMs, roll) {
  const events = [];
  state.secondMs += elapsedMs;
  if (state.secondMs >= 1000) {
    state.secondMs -= 1000;
    siegeSecond(state, roll, events);
  }
  tickPopup(state.popup, elapsedMs);
  return events;
}

// Death costs what is not worn (gifts are spared) and ends every effect. The
// player is left healed at the return point, ready for when the game goes on.
function die(state, events) {
  const { player } = state;
  removeDaedricWeapon(player);
  clearEffectsOnDeath(player);
  const lost = stripOnDeath(player, state.world.data.items, { keepGifts: true }).length;
  player.hp = player.maxHp;
  player.magicka = player.maxMagicka;
  player.fatigue = player.maxFatigue;
  removeRoamer(state.world, state.pos.level);
  state.pos = { ...RETURN_POINT };
  state.camp = createCamp();
  state.dead = true;
  state.pending = {};
  clearPopup(state.popup);
  events.push({ type: 'death', lost });
}

// Returns whether the game has ended for this tick.
function checkDeath(state, events) {
  if (!state.dead && effectiveHp(state.player) <= 0) die(state, events);
  return state.dead;
}

function openChestAt(state, at, chest, events) {
  const result = openChest(state.world, state.player, at.level, chest);
  if (!result) return;
  showMessage(state.popup, result.message);
  events.push({ type: 'chestOpened', chest, found: result.found });
}

function interact(state, events) {
  const { at, monster, chest, npc } = lookAhead(state.world, state.pos);
  if (monster) return false;
  if (chest) openChestAt(state, at, chest, events);
  else if (npc) events.push({ type: 'interact', npc });
  return false;
}

function attack(state, roll, events) {
  const { at, monster } = lookAhead(state.world, state.pos);
  if (!monster || !attackReady(state.now - state.attackAt)) return false;
  state.attackAt = state.now;

  noteAttack(state.player);
  const fighter = fighterOf(state);
  const result = playerAttack(fighter, monster, statsOf(state, monster), roll);
  settle(state, fighter);
  events.push({ type: 'attack', monster, outcome: result.outcome, damage: result.damage });
  train(state, result.skillGain, events);
  if (monster.hp <= 0) slay(state, monster, at.level, roll, events);
  return true;
}

function cycle(state) {
  const { player } = state;
  player.readiedSpell = readiedSpell(player);
  const next = cycleSpell(player);
  if (next === null) showMessage(state.popup, MESSAGES.noSpells);
  else showMessage(state.popup, namedMessage(state.world.data.spells[next - 1].name, ALWAYS));
  return false;
}

function cast(state, roll, events) {
  const { player } = state;
  const { spells, items } = state.world.data;
  const id = readiedSpell(player);
  if (id === null) {
    showMessage(state.popup, MESSAGES.noSpells);
    return false;
  }
  if (castRefusal(player, id, spells)) {
    showMessage(state.popup, MESSAGES.notEnoughMagicka);
    return false;
  }
  if (state.now - state.castAt < SPELL_COOLDOWN_MS) return false;
  state.castAt = state.now;

  const offensive = isOffensive(spells[id - 1]);
  const ahead = offensive ? lookAhead(state.world, state.pos) : {};
  const { monster } = ahead;
  const result = castSpell(
    player, id, { spells, items, monster, row: monster && statsOf(state, monster) }, roll);
  if (!result.cast) {
    showMessage(state.popup, MESSAGES.noMonster);
    return true;
  }
  events.push({ type: 'cast', spellId: id, offensive, outcome: result.outcome });
  if (result.skillUps) events.push({ type: 'skillUp' });
  if (result.killed) slay(state, monster, ahead.at.level, roll, events);
  return true;
}

function arrive(state, result, events) {
  const from = state.pos.level;
  // A bag on the warp square is collected before the warp.
  const landed = result.kind === 'portal' ? result.mark : result.pos;
  const { picked, message } = pickUpBag(state.world, state.player, landed);
  if (result.kind === 'portal') {
    state.player.warpMark = result.mark;
    removeRoamer(state.world, from);
  }
  state.pos = result.pos;
  onPlayerStepped(state.quest);
  spendStep(state.player);
  const changedLevel = from !== result.pos.level;
  if (changedLevel) showMessage(state.popup, namedMessage(levelName(result.pos.level)));
  events.push({ type: 'moved', changedLevel, portal: result.kind === 'portal' });

  if (message) showMessage(state.popup, message);
  if (picked.length) events.push({ type: 'pickedUp', picked });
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
  else if (typeof request === 'number') events.push({ type: 'moved', changedLevel: false, portal: false });
  return true;
}

// A step or turn that leaves a chest or a person ahead names them, once. Only
// the action opens the chest or starts the talk.
function moveAndLook(state, request, events) {
  const acted = move(state, request, events);
  if (!canMove(state.player)) return acted;
  const { chest, npc } = lookAhead(state.world, state.pos);
  if (chest) showMessage(state.popup, MESSAGES.chest);
  if (npc) showMessage(state.popup, namedMessage(npc.name));
  return acted;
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
  if (take('cycle')) return cycle(state);
  if (take('attack')) return attack(state, roll, events);
  const request = take('move');
  return request ? moveAndLook(state, request, events) : false;
}

// Using an item from the pack, between ticks. Returns null if it cannot be
// used, else { id, consumed, events }, with the events of a killing rune
// included. A Warp Rune moves state.pos.
export function useInventoryItem(state, slot, roll) {
  const { world, player, pos } = state;
  const { at, monster } = lookAhead(world, pos);
  const result = useItem(player, slot, world.data.items, {
    roll, pos, monster, monsters: world.data.monsters,
  });
  if (!result) return null;
  const events = [];
  for (const event of result.events) {
    events.push(event);
    if (event.type === 'warp') {
      if (event.pos.level === CAMP_LEVEL) removeRoamer(world, state.pos.level);
      state.pos = { ...event.pos };
      state.camp = createCamp();
    } else if (event.type === 'monsterKilled') slay(state, event.monster, at.level, roll, events);
  }
  return { ...result, events };
}

// Advances the game by one tick and returns what happened, in order:
//   moved { changedLevel, portal }   the player stepped or turned
//   monsterMoved
//   monsterAttack { monster, outcome, damage, ailment }   outcome 0 is a miss
//   attack { monster, outcome, damage }
//   cast { spellId, offensive, outcome }
//   monsterDied { monster }
//   spawned { monsters }             Snow Mirage
//   chestOpened { chest, found }     found is null with a full pack
//   pickedUp { picked }              items taken from a bag
//   interact { npc }                 the caller opens that screen
//   skillUp
//   camped { outcome, monsters }     rest ended: 'complete' or 'disturbed'
//   safeCampingLost                  a Camp Ward wore out
//   drained                          an ailment changed HP or magicka
//   expired { effects }              spell timers that ran out
//   ambush { monsters }              a wave arrived
//   victory                          the final boss died
//   overrun                          too many attackers; nothing more happens
//   death { lost }                   nothing more happens after this
//   levelUp                          last; repeats until the choice is made
export function step(state, requests, elapsedMs, roll) {
  const events = [];
  if (state.dead || state.quest.ended) return events;

  let rested = false;
  if (state.camp.mode) {
    if (campTick(state, elapsedMs, roll, events)) {
      queue(state, requests);
      delete state.pending.camp;
      secondTick(state, elapsedMs, roll, events);
      checkDeath(state, events);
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

  if (checkDeath(state, events)) return events;

  const fighter = fighterOf(state);
  regenFatigue(fighter, elapsedMs, acted);
  settle(state, fighter);

  secondTick(state, elapsedMs, roll, events);
  if (checkDeath(state, events)) return events;

  tickPopup(state.popup, elapsedMs);
  // A monster's name comes back whenever the popup is free.
  if (!state.popup.lines && !state.camp.mode) {
    const { monster } = lookAhead(state.world, state.pos);
    if (monster) showMessage(state.popup, namedMessage(monster.name));
  }
  if (state.player.levelUpPending) events.push({ type: 'levelUp' });
  return events;
}
