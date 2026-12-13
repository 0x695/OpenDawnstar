import { saveCharacter, addItemToInventory, autoEquip, clearProgress, saveQuestState } from '../save.js';
import { isEquippable, equipSlot } from '../items.js';
import { CLASS_STATS, CLASS_SKILLS, computeCoreStats } from '../wikiData.js';
import { newQuestState } from '../quest.js';
import { loadCharData, loadItemData } from '../data.js';
import { render, session } from '../session.js';
import { initLivePlayer, enterCamp, resetRun } from '../play.js';
import { NEW_GAME_START } from '../sim/world.js';
import { showMainMenu } from './menus.js';

export async function showClassSelect() {
  const data = await loadCharData();
  const names = data.classNames;
  render(`
    <h1>New Game</h1>
    <p class="sub">Select a Class:</p>
    <div id="classes"></div>
    <div class="btn-row">
      <button class="btn secondary" id="back">Back</button>
      <button class="btn" id="next">Continue</button>
    </div>
  `);
  const wrap = document.getElementById('classes');
  names.forEach((name, idx) => {
    const stats = CLASS_STATS[name];
    const core = computeCoreStats(data.classStats[idx]);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'class-card' + (idx === session.selectedClassIndex ? ' selected' : '');
    card.innerHTML = `
      <span class="card-title">${name} <span style="opacity:.6;font-weight:normal">(${stats.race})</span></span>
      <span class="stats">
        <span>Health ${core.health}</span>
        <span>Magicka ${core.magicka}</span>
        <span>Fatigue ${core.fatigue}</span>
      </span>
    `;
    card.addEventListener('click', () => {
      session.selectedClassIndex = idx;
      showClassSelect();
    });
    wrap.appendChild(card);
  });
  // Re-rendering replaces the cards, so put focus back on the selected one.
  const selectedCard = wrap.querySelector('.class-card.selected');
  if (selectedCard) selectedCard.focus();
  document.getElementById('back').addEventListener('click', showMainMenu);
  document.getElementById('next').addEventListener('click', showCharacterMain);
}

export async function showCharacterMain() {
  const data = await loadCharData();
  const name = data.classNames[session.selectedClassIndex];
  render(`
    <h1>Character</h1>
    <p class="sub">You selected: <strong>${name}</strong></p>
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      <button class="btn secondary" id="info">See Class Info</button>
      <button class="btn" id="create">Create Character</button>
    </div>
  `);
  document.getElementById('info').addEventListener('click', showClassInfo);
  document.getElementById('create').addEventListener('click', showNameEntry);
}

export async function showClassInfo() {
  const data = await loadCharData();
  const idx = session.selectedClassIndex;
  const name = data.classNames[idx];
  const stats = CLASS_STATS[name];
  const core = computeCoreStats(data.classStats[idx]);
  const skills = CLASS_SKILLS[name];
  const attrRow = ['str', 'int', 'wil', 'agi', 'spd', 'end', 'per', 'luc']
    .map((k) => `<span>${k.toUpperCase()} ${stats[k]}</span>`).join(' ');
  const skillRows = Object.entries(skills).map(([k, v]) => `<div>${k}: ${v}</div>`).join('');
  render(`
    <h1>${name}</h1>
    <div class="sub">
      <div><strong>Race:</strong> ${stats.race}</div>
      <div><strong>Health:</strong> ${core.health} &nbsp; <strong>Magicka:</strong> ${core.magicka} &nbsp; <strong>Fatigue:</strong> ${core.fatigue}</div>
      <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;opacity:.85">${attrRow}</div>
      <div style="margin-top:12px"><strong>Starting Skills</strong>${skillRows}</div>
      <div style="margin-top:12px"><strong>Starting Gear:</strong> ${stats.armor}, ${stats.weapon}</div>
      ${stats.spells.length ? `<div><strong>Starting Spells:</strong> ${stats.spells.join(', ')}</div>` : ''}
    </div>
    <div class="btn-row"><button class="btn secondary" id="back">Back</button></div>
  `);
  document.getElementById('back').addEventListener('click', showCharacterMain);
}

export function showNameEntry() {
  render(`
    <h1>Enter name</h1>
    <p class="sub">Enter a name for your character</p>
    <div class="field">
      <input type="text" id="name" maxlength="10" autofocus>
    </div>
    <div class="error" id="err"></div>
    <div class="btn-row">
      <button class="btn secondary" id="back">Back</button>
      <button class="btn" id="ok">OK</button>
    </div>
  `);
  const input = document.getElementById('name');
  const err = document.getElementById('err');
  const confirm = async () => {
    const val = input.value.trim();
    if (val.length < 3) {
      err.textContent = "Your character name must be at least 3 letters";
      return;
    }
    const data = await loadCharData();
    const className = data.classNames[session.selectedClassIndex];
    saveCharacter({ name: val, className, classIndex: session.selectedClassIndex, gold: 100, inventory: [] });
    clearProgress(); // fresh character shouldn't inherit a previous one's in-dungeon state
    resetRun(); // nor a previous one's world
    session.questState = newQuestState(); // fresh traitor mystery per playthrough
    saveQuestState(session.questState);
    await grantStartingGear(className);
    await initLivePlayer(val, className, session.selectedClassIndex);
    showCharacterCreated(val, className);
  };
  document.getElementById('ok').addEventListener('click', confirm);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirm(); });
  document.getElementById('back').addEventListener('click', showCharacterMain);
}

export function showCharacterCreated(name, className) {
  const stats = CLASS_STATS[className];
  render(`
    <h1>Character Created!</h1>
    <p class="sub">${name} the ${className} of ${stats.race} awaits Dawnstar,
    armed with a ${stats.weapon} and ${stats.armor}${stats.spells.length ? `, knowing ${stats.spells.join(', ')}` : ''}.</p>
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      <button class="btn" id="enter">Enter Dawnstar</button>
      <button class="btn secondary" id="menu">Back to Main Menu</button>
    </div>
  `);
  document.getElementById('menu').addEventListener('click', showMainMenu);
  document.getElementById('enter').addEventListener('click', () => enterCamp(NEW_GAME_START));
}

export async function grantStartingGear(className) {
  const items = await loadItemData();
  const stats = CLASS_STATS[className];
  for (const gearName of [stats.weapon, stats.armor]) {
    const idx = items.names.indexOf(gearName);
    if (idx === -1) continue; // flavor name didn't match an itemsin.json entry — skip rather than guess
    addItemToInventory(idx, gearName);
    if (isEquippable(items, idx)) autoEquip(idx, equipSlot(items, idx));
  }
}
