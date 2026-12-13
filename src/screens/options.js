import { loadCharacter, loadSaveSlot, writeSaveSlot, restoreSaveSlot } from '../save.js';
import { itemName, SLOT_NAMES } from '../items.js';
import { sfx } from '../audio.js';
import { loadCharData, loadItemData, loadSpellData } from '../data.js';
import { render, session, persistQuestState } from '../session.js';
import { persistProgress, mountDungeon, resetRun, resumeGame } from '../play.js';
import { levelName } from '../sim/world.js';
import { showMainMenu, showHelpStub } from './menus.js';

// In-game Options menu, styled to match the original's actual UI (a
// screenshot of the real "Options" screen was used as the reference:
// black header, copper body, bold yellow items, gray selected-row
// highlight, black Back/Select footer). Reuses the same unmount/remount
// pattern already proven safe by the view-toggle feature — render()
// already cleans up the dungeon view's keyboard listener, and
// mountDungeon() restores the exact same position when we return.
export function showOptionsMenu() {
  const optionItems = [
    ['Stats', () => showStats(showOptionsMenu)],
    ['Inventory', () => showInventory(showOptionsMenu)],
    ['Skills', () => showSkills(showOptionsMenu)],
    ['Spells', () => showSpellsList(showOptionsMenu)],
    ['Camp', () => mountDungeon({ camp: true })],
    ['Save Game', () => saveGameAction()],
    ['Load Game', () => loadGameAction()],
    ['Help', () => showHelpStub(showOptionsMenu)],
    ['Quit Game', () => quitGameAction()],
  ];
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Options</div>
      <div class="og-menu-body" id="og-body"></div>
      <div class="og-menu-footer">
        <button id="og-back">Back</button>
        <span>Select</span>
      </div>
    </div>
  `);
  const body = document.getElementById('og-body');
  optionItems.forEach(([label, handler], i) => {
    const btn = document.createElement('button');
    btn.className = 'og-menu-item' + (i === 1 ? ' selected' : '');
    btn.textContent = label;
    btn.addEventListener('click', () => { sfx.click(); handler(); });
    body.appendChild(btn);
  });
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); mountDungeon(); });
}

export async function showStats(backTo) {
  const data = await loadCharData();
  const c = loadCharacter();
  const row = data.classStats[c.classIndex];
  const attrs = [['STR', row[2]], ['INT', row[3]], ['WIL', row[4]], ['AGI', row[5]], ['SPD', row[6]], ['END', row[7]], ['PER', row[8]], ['LUC', row[9]]];
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Stats</div>
      <div class="og-menu-body"><div class="og-content">
        <h2>${session.livePlayer.name}, the ${session.livePlayer.className}</h2>
        <div class="og-stat-row"><span>Level</span><span>${session.livePlayer.level}</span></div>
        <div class="og-stat-row"><span>Health</span><span>${session.livePlayer.hp} / ${session.livePlayer.maxHp}</span></div>
        <div class="og-stat-row"><span>Magicka</span><span>${session.livePlayer.magicka} / ${session.livePlayer.maxMagicka}</span></div>
        <div class="og-stat-row"><span>Fatigue</span><span>${Math.round(session.livePlayer.fatigue)} / ${session.livePlayer.maxFatigue}</span></div>
        <div class="og-stat-row"><span>Gold</span><span>${c.gold || 0}</span></div>
        ${attrs.map(([n, v]) => `<div class="og-stat-row"><span>${n}</span><span>${v}</span></div>`).join('')}
      </div></div>
      <div class="og-menu-footer"><button id="og-back">Back</button><span></span></div>
    </div>
  `);
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); backTo(); });
}

export async function showSkills(backTo) {
  const data = await loadCharData();
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Skills</div>
      <div class="og-menu-body"><div class="og-content">
        ${data.skillNames.map((name, i) => {
          const pair = session.livePlayer.skillPairs[i] || [0, 0];
          return `<div class="og-stat-row"><span>${name}</span><span>${pair[0]} / ${pair[1]}</span></div>`;
        }).join('')}
      </div></div>
      <div class="og-menu-footer"><button id="og-back">Back</button><span></span></div>
    </div>
  `);
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); backTo(); });
}

export async function showSpellsList(backTo) {
  const spells = await loadSpellData();
  const known = session.livePlayer.knownSpellIds.map((id) => spells[id - 1]);
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Spells</div>
      <div class="og-menu-body"><div class="og-content">
        ${known.length ? known.map((sp) => `
          <div style="margin-bottom:10px">
            <div class="og-stat-row"><span><strong>${sp.name}</strong></span><span>${sp.e} MP</span></div>
            <div style="font-size:.85em;opacity:.8">${sp.description}</div>
          </div>
        `).join('') : '<p>No spells known.</p>'}
      </div></div>
      <div class="og-menu-footer"><button id="og-back">Back</button><span></span></div>
    </div>
  `);
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); backTo(); });
}

export function saveGameAction() {
  persistProgress();
  persistQuestState();
  writeSaveSlot();
  sfx.gold();
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Save Game</div>
      <div class="og-menu-body"><div class="og-content"><p>Game saved.</p></div></div>
      <div class="og-menu-footer"><button id="og-back">Back</button><span></span></div>
    </div>
  `);
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); showOptionsMenu(); });
}

export function loadGameAction() {
  const slot = loadSaveSlot();
  const where = slot && slot.progress ? ` in ${levelName(slot.progress.level)}` : '';
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Load Game</div>
      <div class="og-menu-body"><div class="og-content">
        <p>${slot ? `Load ${slot.character.name}${where}? Anything since that save will be lost.` : 'No saved game found.'}</p>
      </div></div>
      <div class="og-menu-footer"><button id="og-back">Back</button>${slot ? '<button id="og-confirm">Load</button>' : '<span></span>'}</div>
    </div>
  `);
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); showOptionsMenu(); });
  const confirmBtn = document.getElementById('og-confirm');
  if (confirmBtn) confirmBtn.addEventListener('click', () => {
    sfx.door();
    if (!restoreSaveSlot()) return;
    resetRun();
    resumeGame();
  });
}

export function quitGameAction() {
  render(`
    <div class="og-menu">
      <div class="og-menu-header">Quit Game</div>
      <div class="og-menu-body"><div class="og-content"><p>Return to the main menu? Your progress is already saved.</p></div></div>
      <div class="og-menu-footer"><button id="og-back">Back</button><button id="og-confirm">Quit</button></div>
    </div>
  `);
  document.getElementById('og-back').addEventListener('click', () => { sfx.click(); showOptionsMenu(); });
  document.getElementById('og-confirm').addEventListener('click', () => {
    sfx.click();
    persistProgress();
    resetRun();
    showMainMenu();
  });
}

export async function showInventory(backTo) {
  const items = await loadItemData();
  const c = loadCharacter();
  const equipped = c.equipped || [null, null, null, null, null, null, null];
  const equipRows = SLOT_NAMES.slice(0, 6).map((label, slot) => {
    const idx = equipped[slot];
    return `<div><strong>${label}:</strong> ${idx != null ? itemName(items, idx) : '(empty)'}</div>`;
  }).join('');
  const invRows = (c.inventory || []).length
    ? c.inventory.map((it) => `<div>${it.name}</div>`).join('')
    : '<div style="opacity:.6">Nothing carried yet.</div>';
  render(`
    <h1>Inventory</h1>
    <div class="sub">
      <div style="margin-bottom:12px"><strong>${c.gold || 0} gold</strong></div>
      <strong>Equipped</strong>
      ${equipRows}
      <div style="margin-top:12px"><strong>Carried</strong></div>
      ${invRows}
    </div>
    <div class="btn-row"><button class="btn secondary" id="back">Back</button></div>
  `);
  document.getElementById('back').addEventListener('click', () => backTo());
}
