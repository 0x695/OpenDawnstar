import {
  saveCharacter, loadCharacter, saveProgress, loadProgress, addItemToInventory, autoEquip,
  loadDifficulty, difficultyMultiplier,
} from './save.js';
import { equipSlot } from './items.js';
import {
  CAMP_LEVEL, LAST_LEVEL, NEW_GAME_START, RETURN_POINT,
  createWorld, entryPosition, levelName, savedPosition, worldChanges,
} from './sim/world.js';
import { createSim, step } from './sim/step.js';
import { createAmbush, createCamp } from './sim/camp.js';
import { startClock } from './realtime.js';
import { mountDungeonView } from './dungeonView.js';
import { mountFirstPersonView } from './firstPersonView.js';
import { skillPairsFromRow } from './combat.js';
import { DAEDRIC_WEAPON_ITEM_INDEX } from './spellEffects.js';
import { CLASS_STATS, computeCoreStats } from './wikiData.js';
import { sfx } from './audio.js';
import { loadCharData, loadMonsterData, loadItemData, loadSpellData, loadGeomData, loadDropData } from './data.js';
import { render, app, session, ensureQuestState, persistQuestState } from './session.js';
import { showMainMenu } from './screens/menus.js';
import { showOptionsMenu } from './screens/options.js';
import { showChest, showGameOver, showOverrun, showVictory } from './screens/encounters.js';
import { showShop, showEustacia, showChampion } from './screens/npcs.js';

export async function initLivePlayer(name, className, classIndex) {
  const data = await loadCharData();
  const row = data.classStats[classIndex];
  const core = computeCoreStats(row);
  const skillPairs = skillPairsFromRow(row);
  const spells = await loadSpellData();
  const knownSpellNames = CLASS_STATS[className].spells;
  const knownSpellIds = knownSpellNames
    .map((n) => spells.findIndex((s) => s.name === n) + 1)
    .filter((id) => id > 0);
  session.livePlayer = {
    name, className, hp: core.health, maxHp: core.health,
    magicka: core.magicka, maxMagicka: core.magicka,
    fatigue: core.fatigue, maxFatigue: core.fatigue,
    level: 1, levelXp: 0,
    spellDurations: new Array(25).fill(0),
    skillPairs, knownSpellIds,
    endurance: row[7],
    ailments: 0, safeCamping: false, increaseHarm: false, increaseArmor: false,
    starFrost: false, specialEncounterResolved: false,
  };
}

export async function ensureLivePlayer() {
  if (session.livePlayer) return session.livePlayer;
  const c = loadCharacter();
  if (!c) return null;
  await initLivePlayer(c.name, c.className, c.classIndex);
  // initLivePlayer builds a level-1 character from the class table, so lay
  // the saved stats over it. Without this, any entry point other than
  // "Resume" would reset the character and then autosave over the real one.
  const saved = loadProgress();
  if (saved && saved.player) Object.assign(session.livePlayer, saved.player);
  // Page was closed on the death screen: wake up healed, as Continue would.
  if (session.livePlayer.hp <= 0) session.livePlayer.hp = session.livePlayer.maxHp;
  return session.livePlayer;
}

export function resetRun() {
  session.livePlayer = null;
  session.questState = null;
  session.world = null;
  session.sim = null;
  session.pos = null;
  session.mark = null;
  session.ambush = null;
}

export async function ensureWorld() {
  if (session.world) return session.world;
  const [geom, monsters, items, drops, spells] = await Promise.all(
    [loadGeomData(), loadMonsterData(), loadItemData(), loadDropData(), loadSpellData()]);
  const saved = loadProgress();
  session.world = createWorld({ geom, monsters, items, drops, spells }, (saved && saved.levels) || {});
  session.mark = (saved && saved.mark) || null;
  session.pos = saved ? savedPosition(session.world, saved) : null;
  session.ambush = (saved && saved.ambush) || null;
  return session.world;
}

// Loads what is needed, puts the player where choosePosition says, and draws.
async function enterWorld(choosePosition) {
  closeView();
  const serial = ++session.screenSerial;
  await ensureLivePlayer();
  await ensureWorld();
  // Another screen was opened while this one was loading.
  if (serial !== session.screenSerial) return;
  session.pos = { ...choosePosition(session.pos) };
  if (session.sim) session.sim.camp = createCamp(); // walking away ends a rest
  mountDungeon();
}

// Without an arrival point: stay put if already in camp, otherwise come back to
// the return point (or the start, for a character who has not been anywhere).
export function enterCamp(arrival) {
  return enterWorld((pos) => {
    if (arrival) return arrival;
    if (!pos) return NEW_GAME_START;
    return pos.level === CAMP_LEVEL ? pos : RETURN_POINT;
  });
}

export function enterLevel(level) {
  return enterWorld(() => entryPosition(session.world.data.geom, level));
}

export function resumeGame() {
  return enterWorld((pos) => pos || NEW_GAME_START);
}

function removeConjuredWeapon() {
  const c = loadCharacter();
  if (!c) return;
  c.equipped = (c.equipped || []).map((idx) => (idx === DAEDRIC_WEAPON_ITEM_INDEX ? null : idx));
  c.inventory = (c.inventory || []).filter((it) => it.index !== DAEDRIC_WEAPON_ITEM_INDEX);
  saveCharacter(c);
}

function removeCarriedItem(index) {
  const c = loadCharacter();
  const at = c?.inventory?.findIndex((it) => it.index === index) ?? -1;
  if (at < 0) return;
  c.inventory.splice(at, 1);
  saveCharacter(c);
}

// Death ends every running spell.
export function endSpellEffects() {
  session.livePlayer.spellDurations?.fill(0);
  removeConjuredWeapon();
}

export function persistProgress() {
  if (!session.livePlayer || !session.world || !session.pos) return;
  const { level, x, y, facing } = session.pos;
  saveProgress({
    level,
    pos: { x, y, facing },
    mark: session.mark,
    ambush: session.ambush,
    levels: worldChanges(session.world),
    player: {
      hp: session.livePlayer.hp, maxHp: session.livePlayer.maxHp,
      magicka: session.livePlayer.magicka, maxMagicka: session.livePlayer.maxMagicka,
      fatigue: session.livePlayer.fatigue, maxFatigue: session.livePlayer.maxFatigue,
      level: session.livePlayer.level, levelXp: session.livePlayer.levelXp,
      skillPairs: session.livePlayer.skillPairs,
      spellDurations: session.livePlayer.spellDurations,
      readiedSpell: session.livePlayer.readiedSpell,
      starFrost: session.livePlayer.starFrost,
      specialEncounterResolved: session.livePlayer.specialEncounterResolved,
    },
  });
}

// The waves that follow the accusation: the player is put back in the middle of
// Dawnstar, and a correct accusation earns the StarFrost bonus.
export function beginAmbush(correct) {
  session.ambush = createAmbush(correct);
  session.livePlayer.specialEncounterResolved = true;
  if (correct) session.livePlayer.starFrost = true;
  session.pos = { ...NEW_GAME_START };
  persistProgress();
}

// Ends the waves after too many attackers got in, so the game can go on: the
// attackers leave and the accusation can be made again.
function loseTown() {
  session.ambush = null;
  session.world.level(CAMP_LEVEL).monsters.length = 0;
  session.pos = { ...RETURN_POINT };
  const quest = ensureQuestState();
  quest.accused = null;
  persistQuestState();
  persistProgress();
}

function openEncounter({ chest, npc }) {
  if (chest) showChest(chest);
  else if (!npc) return;
  else if (npc.type === 'eustacia') showEustacia(npc);
  else if (npc.type === 'champion') showChampion(npc);
  else showShop(npc);
}

// The six worn slots as sim/combat.js wants them.
function equippedGear() {
  const { items } = session.world.data;
  const worn = loadCharacter()?.equipped || [];
  return Array.from({ length: 6 }, (_, slot) => {
    const idx = worn[slot];
    return idx === null || idx === undefined ? null : { type: items.typeGroup[idx], value: items.tier[idx] };
  });
}

function currentSim() {
  if (session.sim?.world !== session.world || session.sim.player !== session.livePlayer) {
    session.sim = createSim({
      world: session.world,
      player: session.livePlayer,
      endurance: session.livePlayer.endurance,
      spells: session.world.data.spells,
    });
  }
  Object.assign(session.sim, {
    pos: session.pos,
    mark: session.mark,
    ambush: session.ambush,
    inventory: (loadCharacter()?.inventory || []).map((it) => it.index + 1),
    equipped: equippedGear(),
    damageScale: difficultyMultiplier(loadDifficulty()),
    pending: {},
    dead: false,
  });
  return session.sim;
}

export function closeView() {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
}

const SAFE_CAMPING_INDEX = 95; // item id 96, Camp Ward

const rollDie = (n) => 1 + Math.floor(Math.random() * n);

// Sounds, effects and saves for one tick's events. Returns what should happen
// to the view: the effects to flash, and a screen to open instead, if any.
function handleEvents(sim, events) {
  const flashes = [];
  let changed = false;
  let encounter = null;
  let died = false;
  let ending = null;
  for (const event of events) {
    switch (event.type) {
      case 'moved':
        if (event.portal) sfx.door();
        break;
      case 'monsterAttack':
        if (event.damage > 0) { sfx.hit(); flashes.push('monsterHit'); }
        break;
      case 'attack':
        if (event.outcome > 0) { sfx.hit(); flashes.push('monsterHit'); } else sfx.miss();
        break;
      case 'cast':
        if (event.success && event.spellId === 21) sfx.heal();
        else if (event.success && event.spellId === 16) sfx.paralyze();
        else sfx.cast();
        if (event.success) flashes.push(event.offensive ? 'spellHit' : 'selfSpell');
        break;
      case 'monsterDied': sfx.victory(); break;
      case 'levelUp': sfx.levelUp(); break;
      case 'daedricConjured': {
        const { items } = session.world.data;
        removeConjuredWeapon();
        addItemToInventory(DAEDRIC_WEAPON_ITEM_INDEX, items.names[DAEDRIC_WEAPON_ITEM_INDEX]);
        autoEquip(DAEDRIC_WEAPON_ITEM_INDEX, equipSlot(items, DAEDRIC_WEAPON_ITEM_INDEX));
        sim.equipped = equippedGear();
        break;
      }
      case 'daedricExpired':
        removeConjuredWeapon();
        sim.equipped = equippedGear();
        break;
      case 'safeCampingLost': removeCarriedItem(SAFE_CAMPING_INDEX); break;
      case 'interact': encounter = event; continue;
      case 'victory':
      case 'overrun': ending = event.type; break;
      case 'death': died = true; break;
    }
    changed = true;
  }
  if (changed) persistProgress();
  return { flashes, encounter, died, ending };
}

// Shows the dungeon view and runs the game clock until another screen opens.
// first: requests for the first tick (the Options menu's Camp entry).
export function mountDungeon(first = {}) {
  closeView();
  session.screenSerial++;
  const sim = currentSim();
  let requests = { ...first };

  const mountFn = session.viewMode === 'fp' ? mountFirstPersonView : mountDungeonView;
  const view = mountFn(app, {
    world: session.world,
    getPos: () => session.pos,
    sim,
    request: (more) => Object.assign(requests, more),
    onOptions: () => showOptionsMenu(),
    onLeave: () => (session.pos.level === CAMP_LEVEL ? showMainMenu() : enterCamp()),
  });

  const stopClock = startClock((elapsedMs) => {
    sim.pos = session.pos;
    sim.mark = session.mark;
    const taken = requests;
    requests = {};
    const events = step(sim, taken, elapsedMs, rollDie);
    session.pos = sim.pos;
    session.mark = sim.mark;

    const { flashes, encounter, died, ending } = handleEvents(sim, events);
    if (ending === 'overrun') {
      closeView();
      loseTown();
      sfx.defeat();
      showOverrun();
    } else if (died) {
      closeView();
      sfx.defeat();
      showGameOver();
    } else if (ending === 'victory') {
      closeView();
      session.ambush = null;
      persistProgress();
      sfx.victory();
      showVictory();
    } else if (encounter) {
      closeView();
      openEncounter(encounter);
    } else view.draw(flashes);
  });

  session.activeCleanup = () => {
    stopClock();
    view.destroy();
    sim.pending = {};
    persistProgress();
  };
  document.getElementById('view-toggle')?.addEventListener('click', () => toggleViewMode());
  persistProgress();
}

export function showDungeonSelect() {
  const levels = Array.from({ length: LAST_LEVEL - 1 }, (_, i) => i + 2);
  const buttons = levels
    .map((n) => `<button class="btn secondary" data-dungeon="${n}" title="${levelName(n)}" style="padding:8px">${n}</button>`)
    .join('');
  render(`
    <h1>Choose a Dungeon</h1>
    <p class="sub" style="opacity:.65">A free-roam shortcut to any dungeon, if you want to skip the walk from camp.</p>
    <div class="btn-row"><button class="btn" id="random">Random Dungeon</button></div>
    <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin:14px 0">${buttons}</div>
    <div class="btn-row"><button class="btn secondary" id="back">Back to Camp</button></div>
  `);
  document.getElementById('back').addEventListener('click', () => enterCamp());
  document.getElementById('random').addEventListener('click', () => {
    enterLevel(levels[Math.floor(Math.random() * levels.length)]);
  });
  document.querySelectorAll('[data-dungeon]').forEach((btn) => {
    btn.addEventListener('click', () => enterLevel(Number(btn.dataset.dungeon)));
  });
}

export function toggleViewMode() {
  session.viewMode = session.viewMode === 'fp' ? 'map' : 'fp';
  mountDungeon();
}
