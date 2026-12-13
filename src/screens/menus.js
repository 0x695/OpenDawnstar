import {
  setFlag, hasSavedGame, loadCharacter, loadProgress, saveDifficulty, loadDifficulty,
  loadQuestState, loadSaveSlot, restoreSaveSlot,
} from '../save.js';
import { sfx, setMuted, isMuted } from '../audio.js';
import { loadCharData, loadHelpSections, loadNpcStrings } from '../data.js';
import { render } from '../session.js';
import { enterCamp, resetRun, resumeGame, showDungeonSelect } from '../play.js';
import { NEW_GAME_START, levelName } from '../sim/world.js';
import { showClassSelect } from './creation.js';
import { showInventory } from './inventory.js';
import { endScreen } from '../sim/quest.js';
import { escapeHtml, showMenu } from './ui.js';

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
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'class-card' + (value === current ? ' selected' : '');
    card.style.cursor = 'pointer';
    card.innerHTML = `<span class="card-title">${label}</span><span class="stats"><span>${desc}</span></span>`;
    card.addEventListener('click', () => {
      saveDifficulty(value);
      sfx.click();
      showSettings();
    });
    wrap.appendChild(card);
  });
  // Re-rendering replaces the cards, so put focus back on the selected one.
  const selectedCard = wrap.querySelector('.class-card.selected');
  if (selectedCard) selectedCard.focus();
  document.getElementById('back').addEventListener('click', showMainMenu);
}

export async function showContinue() {
  if (!hasSavedGame()) {
    render(`
      <h1>Unavailable</h1>
      <p class="sub">No game is available for loading.</p>
      <div class="btn-row"><button class="btn" id="back">Back to Main Menu</button></div>
    `);
    document.getElementById('back').addEventListener('click', showMainMenu);
    return;
  }
  const { classNames } = await loadCharData();
  resetRun(); // continue from what is stored, not from this page's last game
  const quest = loadQuestState();
  if (quest?.ended) {
    await showFinished(quest);
    return;
  }
  const c = loadCharacter();
  const progress = loadProgress();
  const resumeLabel = progress ? `Resume in ${levelName(progress.level)}` : null;
  render(`
    <h1>Continue Game</h1>
    <p class="sub">${escapeHtml(c.name)}, the ${classNames[c.classIndex]} &mdash; ${c.gold} gold</p>
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      ${resumeLabel ? `<button class="btn" id="resume">${resumeLabel}</button>` : ''}
      <button class="btn ${resumeLabel ? 'secondary' : ''}" id="enter">${resumeLabel ? 'Start from Dawnstar' : 'Enter Dawnstar'}</button>
      <button class="btn secondary" id="travel">Browse All Dungeons</button>
      <button class="btn secondary" id="inventory">Inventory</button>
      <button class="btn secondary" id="back">Back to Main Menu</button>
    </div>
  `);
  document.getElementById('back').addEventListener('click', showMainMenu);
  document.getElementById('enter').addEventListener('click', () => enterCamp(NEW_GAME_START));
  document.getElementById('travel').addEventListener('click', () => showDungeonSelect());
  document.getElementById('inventory').addEventListener('click', () => showInventory(showContinue));
  if (resumeLabel) {
    document.getElementById('resume').addEventListener('click', () => resumeGame());
  }
}

// A finished game cannot be continued; only the manual save can be gone back to.
async function showFinished(quest) {
  const { title, text } = endScreen(quest, await loadNpcStrings());
  const slot = loadSaveSlot();
  showMenu({
    title,
    prompt: text,
    back: showMainMenu,
    entries: slot?.character && !slot.quest?.ended ? [{
      label: 'Load saved game',
      onSelect: () => {
        if (!restoreSaveSlot()) return;
        resetRun();
        resumeGame();
      },
    }] : [],
  });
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
