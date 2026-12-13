import { saveCharacter, loadCharacter, saveProgress, loadProgress } from './save.js';
import {
  CAMP_LEVEL, LAST_LEVEL, NEW_GAME_START, RETURN_POINT,
  createWorld, entryPosition, levelName, lookAhead, savedPosition, step, worldChanges,
} from './sim/world.js';
import { mountDungeonView } from './dungeonView.js';
import { mountFirstPersonView } from './firstPersonView.js';
import { skillPairsFromRow } from './combat.js';
import { tickSpellDurations, DAEDRIC_WEAPON_ITEM_INDEX } from './spellEffects.js';
import { CLASS_STATS, computeCoreStats } from './wikiData.js';
import { sfx } from './audio.js';
import { loadCharData, loadMonsterData, loadItemData, loadSpellData, loadGeomData, loadDropData } from './data.js';
import { render, app, session } from './session.js';
import { showMainMenu } from './screens/menus.js';
import { showOptionsMenu } from './screens/options.js';
import { showCombat, showChest } from './screens/encounters.js';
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
  session.pos = null;
  session.mark = null;
}

export async function ensureWorld() {
  if (session.world) return session.world;
  const [geom, monsters, items, drops] = await Promise.all(
    [loadGeomData(), loadMonsterData(), loadItemData(), loadDropData()]);
  const saved = loadProgress();
  session.world = createWorld({ geom, monsters, items, drops }, (saved && saved.levels) || {});
  session.mark = (saved && saved.mark) || null;
  session.pos = saved ? savedPosition(session.world, saved) : null;
  return session.world;
}

// Loads what is needed, puts the player where choosePosition says, and draws.
async function enterWorld(choosePosition) {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  await ensureLivePlayer();
  await ensureWorld();
  session.pos = { ...choosePosition(session.pos) };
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

export function tickPlayerSpellEffects() {
  if (!session.livePlayer) return;
  const expired = tickSpellDurations(session.livePlayer);
  if (expired.includes(6)) {
    // Daedric Weapon expired — real behavior: unequip the conjured
    // weapon if it's still equipped (canvas.py: "if i == 5: remove
    // equipped item 101").
    const c = loadCharacter();
    if (c && c.equipped && c.equipped[0] === DAEDRIC_WEAPON_ITEM_INDEX) {
      c.equipped[0] = null;
      saveCharacter(c);
    }
  }
}

export function persistProgress() {
  if (!session.livePlayer || !session.world || !session.pos) return;
  const { level, x, y, facing } = session.pos;
  saveProgress({
    level,
    pos: { x, y, facing },
    mark: session.mark,
    levels: worldChanges(session.world),
    player: {
      hp: session.livePlayer.hp, maxHp: session.livePlayer.maxHp,
      magicka: session.livePlayer.magicka, maxMagicka: session.livePlayer.maxMagicka,
      fatigue: session.livePlayer.fatigue, maxFatigue: session.livePlayer.maxFatigue,
      level: session.livePlayer.level, levelXp: session.livePlayer.levelXp,
      skillPairs: session.livePlayer.skillPairs,
      spellDurations: session.livePlayer.spellDurations,
    },
  });
}

function afterPlayerMoved() {
  tickPlayerSpellEffects();
  persistProgress();
}

function openEncounter({ monster, chest, npc }) {
  if (monster) showCombat(monster);
  else if (chest) showChest(chest);
  else if (!npc) return;
  else if (npc.type === 'eustacia') showEustacia(npc);
  else if (npc.type === 'champion') showChampion(npc);
  else showShop(npc);
}

// One step in direction dir. Returns whether the view needs redrawing, and
// whether the player is now in another level.
function movePlayer(dir, back) {
  const result = step(session.world, session.pos, dir, back);
  if (result.kind === 'blocked') return { moved: false };
  if (result.kind !== 'move' && result.kind !== 'portal') {
    openEncounter(result);
    return { moved: false };
  }
  const from = session.pos.level;
  if (result.kind === 'portal') {
    session.mark = result.mark;
    sfx.door();
  }
  session.pos = result.pos;
  afterPlayerMoved();
  return { moved: true, changedLevel: from !== result.pos.level };
}

export function mountDungeon() {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  const opts = {
    world: session.world,
    getPos: () => session.pos,
    player: session.livePlayer,
    onStep: movePlayer,
    onFace: (facing) => { session.pos = { ...session.pos, facing }; },
    onTurn: (delta) => {
      session.pos = { ...session.pos, facing: ((session.pos.facing - 1 + delta + 4) % 4) + 1 };
      afterPlayerMoved();
    },
    onAct: () => openEncounter(lookAhead(session.world, session.pos)),
    onOptions: () => showOptionsMenu(),
    onLeave: () => (session.pos.level === CAMP_LEVEL ? showMainMenu() : enterCamp()),
  };
  const mountFn = session.viewMode === 'fp' ? mountFirstPersonView : mountDungeonView;
  const result = mountFn(app, opts);
  Promise.resolve(result).then((cleanup) => {
    session.activeCleanup = cleanup;
    const btn = document.getElementById('view-toggle');
    if (btn) btn.addEventListener('click', toggleViewMode);
    persistProgress();
  });
}

export function showDungeonSelect() {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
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
