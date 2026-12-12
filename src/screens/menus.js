import { setFlag, hasSavedGame, loadCharacter, loadProgress, saveDifficulty, loadDifficulty } from '../save.js';
import { sfx, setMuted, isMuted } from '../audio.js';
import { loadHelpSections } from '../data.js';
import { render, session } from '../session.js';
import { ensureLivePlayer, enterCamp, enterDungeon, showDungeonSelect } from '../play.js';
import { showClassSelect } from './creation.js';
import { showInventory } from './options.js';

export function showWelcome() {
  render(`
    <h1>The Elder Scrolls Travels: Dawnstar</h1>
    <p class="sub">Welcome! Please peruse our manufactured mayhem makers.</p>
    <p class="sub" style="opacity:.6">(The original game showed a "recycle your phone's power" message
    here on first launch and refused to actually start \u2014 that quirk is skipped in this port.)</p>
    <div class="btn-row">
      <button class="btn" id="ok">OK</button>
    </div>
  `);
  document.getElementById('ok').addEventListener('click', () => {
    setFlag('welcomed');
    showMainMenu();
  });
}

export function showMainMenu() {
  const items = [
    ['New Game', showClassSelect],
    ['Continue Game', showContinue],
    ['Settings', showSettings],
    ['Help', showHelpStub],
    ['Credits', showCreditsStub],
  ];
  render(`
    <div style="display:flex;justify-content:space-between;align-items:baseline">
      <h1 style="margin-bottom:0;border-bottom:none">Main Menu</h1>
      <button class="icon-btn" id="mute-toggle">${isMuted() ? '\ud83d\udd07' : '\ud83d\udd0a'}</button>
    </div>
    <div style="border-bottom:1px solid #4a3c28;margin-bottom:14px"></div>
    <ul class="menu-list" id="menu"></ul>
  `);
  document.getElementById('mute-toggle').addEventListener('click', (e) => {
    setMuted(!isMuted());
    e.target.textContent = isMuted() ? '\ud83d\udd07' : '\ud83d\udd0a';
    if (!isMuted()) sfx.click();
  });
  const list = document.getElementById('menu');
  items.forEach(([label, handler]) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.addEventListener('click', () => { sfx.click(); handler(); });
    li.appendChild(btn);
    list.appendChild(li);
  });
}

export function showSettings() {
  const current = loadDifficulty();
  const options = [
    ['easy', 'Easy', 'Monsters hit noticeably softer.'],
    ['normal', 'Normal', 'Matches the original game\u2019s numbers exactly.'],
    ['hard', 'Hard', 'Monsters hit noticeably harder.'],
  ];
  render(`
    <h1>Settings</h1>
    <p class="sub" style="opacity:.65">Difficulty isn't part of the original game \u2014 added for this port. It only scales monster damage dealt to you; everything else stays the same.</p>
    <div id="diff-options"></div>
    <div class="btn-row"><button class="btn secondary" id="back">Back</button></div>
  `);
  const wrap = document.getElementById('diff-options');
  options.forEach(([value, label, desc]) => {
    const card = document.createElement('div');
    card.className = 'class-card' + (value === current ? ' selected' : '');
    card.style.cursor = 'pointer';
    card.innerHTML = `<h3>${label}</h3><div class="stats"><span>${desc}</span></div>`;
    card.addEventListener('click', () => {
      saveDifficulty(value);
      sfx.click();
      showSettings();
    });
    wrap.appendChild(card);
  });
  document.getElementById('back').addEventListener('click', showMainMenu);
}

export function showContinue() {
  if (!hasSavedGame()) {
    render(`
      <h1>Unavailable</h1>
      <p class="sub">No game is available for loading.</p>
      <div class="btn-row"><button class="btn" id="back">Back to Main Menu</button></div>
    `);
    document.getElementById('back').addEventListener('click', showMainMenu);
    return;
  }
  const c = loadCharacter();
  const progress = loadProgress();
  const resumeLabel = progress
    ? (progress.scene === 'camp' ? 'Resume in Dawnstar' : `Resume in ${progress.dungeonTitle || 'Dungeon ' + progress.dungeonIndex}`)
    : null;
  render(`
    <h1>Continue Game</h1>
    <p class="sub">${c.name}, the ${c.className} &mdash; ${c.gold || 0} gold</p>
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      ${resumeLabel ? `<button class="btn" id="resume">${resumeLabel}</button>` : ''}
      <button class="btn ${resumeLabel ? 'secondary' : ''}" id="enter">${resumeLabel ? 'Start from Dawnstar' : 'Enter Dawnstar'}</button>
      <button class="btn secondary" id="travel">Browse All Dungeons</button>
      <button class="btn secondary" id="inventory">Inventory</button>
      <button class="btn secondary" id="back">Back to Main Menu</button>
    </div>
  `);
  document.getElementById('back').addEventListener('click', showMainMenu);
  document.getElementById('enter').addEventListener('click', () => enterCamp());
  document.getElementById('travel').addEventListener('click', () => showDungeonSelect());
  document.getElementById('inventory').addEventListener('click', () => showInventory(showContinue));
  if (resumeLabel) {
    document.getElementById('resume').addEventListener('click', async () => {
      await ensureLivePlayer();
      if (progress.player) Object.assign(session.livePlayer, progress.player);
      if (progress.scene === 'camp') {
        enterCamp(progress);
      } else {
        enterDungeon(progress.dungeonIndex, progress.dungeonTitle || `Dungeon ${progress.dungeonIndex}`, progress);
      }
    });
  }
}

export async function showHelpStub(backTo) {
  backTo = backTo || showMainMenu;
  const sections = await loadHelpSections();
  render(`
    <h1>Help</h1>
    <ul class="menu-list" id="menu"></ul>
    <div class="btn-row"><button class="btn secondary" id="back">Back</button></div>
  `);
  const list = document.getElementById('menu');
  sections.forEach((s) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.textContent = s.title;
    btn.addEventListener('click', () => showHelpSection(s, backTo));
    li.appendChild(btn);
    list.appendChild(li);
  });
  document.getElementById('back').addEventListener('click', backTo);
}

export function showHelpSection(section, backTo) {
  render(`
    <h1>${section.title}</h1>
    <p class="sub">${section.body}</p>
    <div class="btn-row"><button class="btn secondary" id="back">Back</button></div>
  `);
  document.getElementById('back').addEventListener('click', () => showHelpStub(backTo));
}

export function showCreditsStub() {
  render(`
    <h1>Credits</h1>
    <p class="sub">The Elder Scrolls Travels: Dawnstar &mdash; original by Vir2L Studios, distributed by Mforma. Browser port in progress.</p>
    <div class="btn-row"><button class="btn secondary" id="back">Back</button></div>
  `);
  document.getElementById('back').addEventListener('click', showMainMenu);
}
