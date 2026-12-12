import { saveCharacter, loadCharacter, saveProgress, loadProgress } from './save.js';
import { generateDungeon, campAsDungeonShape } from './dungeonGenReal.js';
import { mountDungeonView } from './dungeonView.js';
import { mountFirstPersonView } from './firstPersonView.js';
import { skillPairsFromRow } from './combat.js';
import { tickSpellDurations, DAEDRIC_WEAPON_ITEM_INDEX } from './spellEffects.js';
import { CLASS_STATS, computeCoreStats } from './wikiData.js';
import { sfx } from './audio.js';
import { loadCharData, loadMonsterData, loadItemData, loadSpellData, loadGeomData } from './data.js';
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

export function enterCamp(progressToApply) {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  session.currentScene = 'camp';
  session.currentDungeonTitle = 'Dawnstar';
  const mount = async () => {
    await ensureLivePlayer();
    if (!session.campDungeon) {
      const geom = await loadGeomData();
      session.campDungeon = campAsDungeonShape(geom[0].slice(0, 4));
    }
    session.currentDungeon = session.campDungeon;
    if (progressToApply) applyProgress(session.currentDungeon, progressToApply);
    mountDungeon();
  };
  mount();
}

export function enterDungeon(index, title, progressToApply) {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  session.currentScene = 'dungeon';
  session.currentDungeonTitle = title;
  const mount = async () => {
    await ensureLivePlayer();
    const [monsters, items] = await Promise.all([loadMonsterData(), loadItemData()]);
    if (!session.currentDungeon || session.currentDungeon.index !== index) {
      session.currentDungeon = generateDungeon(index, monsters, items.names.map((n, i) => ({ name: n, index: i })));
    }
    if (progressToApply) applyProgress(session.currentDungeon, progressToApply);
    mountDungeon();
  };
  mount();
}

export function applyProgress(dungeon, progress) {
  if (!progress) return;
  for (const m of dungeon.monsters || []) {
    if (progress.deadMonsterIds && progress.deadMonsterIds.includes(m.id)) { m.alive = false; m.hp = 0; }
  }
  for (const c of dungeon.chests || []) {
    if (progress.openedChestIds && progress.openedChestIds.includes(c.id)) c.opened = true;
  }
  if (progress.playerPos) {
    dungeon.playerPos = { x: progress.playerPos.x, y: progress.playerPos.y };
    dungeon.playerPos3d = { x: progress.playerPos.x, y: progress.playerPos.y, facing: progress.playerPos.facing || 1 };
  }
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
  if (!session.livePlayer || !session.currentDungeon) return;
  const pos = session.currentDungeon.playerPos3d || session.currentDungeon.playerPos || session.currentDungeon.start;
  saveProgress({
    scene: session.currentScene,
    dungeonIndex: session.currentDungeon.index,
    dungeonTitle: session.currentDungeonTitle,
    playerPos: { x: pos.x, y: pos.y, facing: pos.facing || 1 },
    deadMonsterIds: (session.currentDungeon.monsters || []).filter((m) => !m.alive).map((m) => m.id),
    openedChestIds: (session.currentDungeon.chests || []).filter((c) => c.opened).map((c) => c.id),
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

export function mountDungeon() {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  const opts = {
    title: session.currentDungeonTitle,
    player: session.livePlayer,
    onExit: () => {
      sfx.door();
      if (session.currentScene === 'dungeon') { enterCamp(); return; }
      render(`
        <h1>Exit reached</h1>
        <p class="sub">You found the way out of ${session.currentDungeonTitle}.</p>
        <div class="btn-row"><button class="btn secondary" id="menu">Back to Main Menu</button></div>
      `);
      document.getElementById('menu').addEventListener('click', showMainMenu);
    },
    onPortal: (gate) => {
      sfx.door();
      if (gate && gate.targetId) {
        enterDungeon(gate.targetId, `Dungeon ${gate.targetId}`);
      } else {
        showDungeonSelect();
      }
    },
    onMonster: (monster) => showCombat(monster),
    onChest: (chest) => showChest(chest),
    onNpc: (npc) => {
      if (npc.type === 'eustacia') showEustacia(npc);
      else if (npc.type === 'champion') showChampion(npc);
      else showShop(npc);
    },
    onMove: () => { tickPlayerSpellEffects(); persistProgress(); },
    onOptions: () => showOptionsMenu(),
    onLeave: () => session.currentScene === 'camp' ? showMainMenu() : enterCamp(),
  };
  const mountFn = session.viewMode === 'fp' ? mountFirstPersonView : mountDungeonView;
  const result = mountFn(app, session.currentDungeon, opts);
  Promise.resolve(result).then((cleanup) => {
    session.activeCleanup = cleanup;
    const btn = document.getElementById('view-toggle');
    if (btn) btn.addEventListener('click', toggleViewMode);
    persistProgress();
  });
}

export function showDungeonSelect() {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  // Real zones span dungeon IDs 2-37 (36 dungeons); our own index 1 is an
  // extra bonus dungeon not part of the real gate-linked structure (see
  // PORT_NOTES.md) — kept selectable here too, just not zone-chained.
  const TOTAL_DUNGEONS = 37;
  const buttons = Array.from({ length: TOTAL_DUNGEONS }, (_, i) => i + 1)
    .map((n) => `<button class="btn secondary" data-dungeon="${n}" style="padding:8px">${n}</button>`)
    .join('');
  render(`
    <h1>Choose a Dungeon</h1>
    <p class="sub" style="opacity:.65">Camp's 4 gates now lead to their real linked dungeons \u2014 this is a free-roam shortcut to any of the 36 if you want to skip the walk.</p>
    <div class="btn-row"><button class="btn" id="random">Random Dungeon</button></div>
    <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin:14px 0">${buttons}</div>
    <div class="btn-row"><button class="btn secondary" id="back">Back to Camp</button></div>
  `);
  document.getElementById('back').addEventListener('click', () => enterCamp());
  document.getElementById('random').addEventListener('click', () => {
    const n = 1 + Math.floor(Math.random() * TOTAL_DUNGEONS);
    enterDungeon(n, `Dungeon ${n}`);
  });
  document.querySelectorAll('[data-dungeon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset.dungeon);
      enterDungeon(n, `Dungeon ${n}`);
    });
  });
}

export function toggleViewMode() {
  // sync position between the two views' separate trackers
  if (session.currentDungeon) {
    if (session.viewMode === 'fp' && session.currentDungeon.playerPos3d) {
      session.currentDungeon.playerPos = { x: session.currentDungeon.playerPos3d.x, y: session.currentDungeon.playerPos3d.y };
    } else if (session.viewMode === 'map' && session.currentDungeon.playerPos) {
      session.currentDungeon.playerPos3d = { ...session.currentDungeon.playerPos, facing: (session.currentDungeon.playerPos3d && session.currentDungeon.playerPos3d.facing) || 1 };
    }
  }
  session.viewMode = session.viewMode === 'fp' ? 'map' : 'fp';
  mountDungeon();
}
