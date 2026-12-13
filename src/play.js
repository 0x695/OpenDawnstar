import {
  saveCharacter, loadCharacter, saveProgress, loadProgress, loadDifficulty, difficultyMultiplier,
  saveQuestState, loadQuestState,
} from './save.js';
import {
  CAMP_LEVEL, LAST_LEVEL, NEW_GAME_START, RETURN_POINT,
  createWorld, entryPosition, levelName, savedPosition, worldChanges,
} from './sim/world.js';
import { createSim, step } from './sim/step.js';
import { createCamp } from './sim/camp.js';
import { createQuest, onDeath } from './sim/quest.js';
import { startClock } from './realtime.js';
import { mountDungeonView } from './dungeonView.js';
import { mountFirstPersonView } from './firstPersonView.js';
import { sfx } from './audio.js';
import { loadMonsterData, loadItemData, loadSpellData, loadGeomData, loadDropData } from './data.js';
import { render, app, session } from './session.js';
import { showMainMenu } from './screens/menus.js';
import { showOptionsMenu } from './screens/options.js';
import { showDeath, showEnding } from './screens/encounters.js';
import { showLevelUp } from './screens/character.js';
import { showShop, showEustacia, showChampion } from './screens/npcs.js';

export function ensurePlayer() {
  if (session.player) return session.player;
  const player = loadCharacter();
  if (!player) return null;
  // Saved at the moment of a lethal drain: wake up healed.
  if (player.hp <= 0) player.hp = player.maxHp;
  session.player = player;
  return player;
}

export const rollDie = (n) => 1 + Math.floor(Math.random() * n);

export function ensureQuest() {
  session.quest ??= loadQuestState() ?? createQuest(rollDie);
  return session.quest;
}

export function resetRun() {
  session.player = null;
  session.quest = null;
  session.world = null;
  session.sim = null;
  session.pos = null;
}

export async function ensureWorld() {
  if (session.world) return session.world;
  const [geom, monsters, items, drops, spells] = await Promise.all(
    [loadGeomData(), loadMonsterData(), loadItemData(), loadDropData(), loadSpellData()]);
  const saved = loadProgress();
  session.world = createWorld({ geom, monsters, items, drops, spells }, (saved && saved.levels) || {});
  session.pos = saved ? savedPosition(session.world, saved) : null;
  return session.world;
}

// The running game without its view, for screens that act on it (the pack).
export async function loadRun() {
  ensurePlayer();
  ensureQuest();
  await ensureWorld();
  session.pos ??= { ...NEW_GAME_START };
  return currentSim();
}

// Loads what is needed, puts the player where choosePosition says, and draws.
async function enterWorld(choosePosition) {
  closeView();
  const serial = ++session.screenSerial;
  ensurePlayer();
  const quest = ensureQuest();
  await ensureWorld();
  // Another screen was opened while this one was loading.
  if (serial !== session.screenSerial) return;
  // A finished game only has its last screen left.
  if (quest.ended) {
    showEnding();
    return;
  }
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

export function persistProgress() {
  if (!session.player) return;
  saveCharacter(session.player);
  if (session.quest) saveQuestState(session.quest);
  if (!session.world || !session.pos) return;
  const { level, x, y, facing } = session.pos;
  saveProgress({ level, pos: { x, y, facing }, levels: worldChanges(session.world) });
}

// Warps and the reveal: puts the player somewhere else without a step.
export function movePlayer(pos) {
  session.pos = { ...pos };
  if (session.sim) session.sim.camp = createCamp();
  persistProgress();
}

function openNpc(npc) {
  if (npc.type === 'eustacia') showEustacia(npc);
  else if (npc.type === 'champion') showChampion(npc);
  else showShop(npc);
}

function currentSim() {
  if (session.sim?.world !== session.world || session.sim.player !== session.player) {
    session.sim = createSim({ world: session.world, player: session.player });
  }
  Object.assign(session.sim, {
    pos: session.pos,
    quest: ensureQuest(),
    damageScale: difficultyMultiplier(loadDifficulty()),
    pending: {},
    dead: false,
  });
  return session.sim;
}

export function closeView() {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
}

// Sounds and saves for one tick's events. Returns what should happen to the
// view: the effects to flash, and a screen to open instead, if any.
function handleEvents(events) {
  const flashes = [];
  let changed = false;
  let npc = null;
  let death = null;
  let ending = null;
  let levelUp = false;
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
        if (event.spellId === 21) sfx.heal();
        else if (event.spellId === 16) sfx.paralyze();
        else sfx.cast();
        flashes.push(event.offensive ? 'spellHit' : 'selfSpell');
        break;
      case 'monsterDied': sfx.victory(); break;
      case 'chestOpened': sfx.chest(); break;
      case 'pickedUp': sfx.chest(); break;
      case 'interact': npc = event.npc; continue;
      case 'levelUp': levelUp = true; continue;
      case 'victory':
      case 'overrun': ending = event.type; break;
      case 'death': death = onDeath(session.quest, session.player); break;
    }
    changed = true;
  }
  if (changed) persistProgress();
  return { flashes, npc, death, ending, levelUp };
}

// Acts on anything that takes the game off the dungeon view. Returns whether
// another screen was opened.
export function leaveView({ npc, death, ending, levelUp }) {
  // A finished game comes first: the same tick may also have been fatal.
  if (ending) {
    closeView();
    showEnding();
  } else if (death) {
    closeView();
    sfx.defeat();
    showDeath(death);
  } else if (levelUp) {
    closeView();
    sfx.levelUp();
    showLevelUp(() => mountDungeon());
  } else if (npc) {
    closeView();
    openNpc(npc);
  } else return false;
  return true;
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
    const taken = requests;
    requests = {};
    const second = session.quest.ambush?.seconds;
    const events = step(sim, taken, elapsedMs, rollDie);
    session.pos = sim.pos;

    const result = handleEvents(events);
    // The siege count moves on in quiet seconds too.
    if (session.quest.ambush?.seconds !== second) saveQuestState(session.quest);
    if (!leaveView(result)) view.draw(result.flashes);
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
