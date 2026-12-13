import { saveCharacter, loadCharacter, addItemToInventory, addGold, autoEquip } from '../save.js';
import { isEquippable, equipSlot } from '../items.js';
import { sfx } from '../audio.js';
import { attemptChampionAction, trainSkill, accuseTraitor, CHAMPION_NAMES, CHAMPION_TEACHABLE } from '../quest.js';
import { loadCharData, loadItemData, loadNpcStrings } from '../data.js';
import { render, ensureQuestState, persistQuestState, session } from '../session.js';
import { enterCamp, mountDungeon, beginAmbush } from '../play.js';
import { NEW_GAME_START } from '../sim/world.js';

export async function showShop(npc) {
  const items = await loadItemData();
  const npcStrings = await loadNpcStrings();
  const character = loadCharacter();
  const lines = npcStrings[npc.dialogueGroup] || [];
  const [greeting, insufficientMsg, successMsg] = lines;

  function render_(message) {
    const c = loadCharacter();
    const wareRows = npc.wares.map((itemId) => {
      const idx = itemId - 1; // wares use 1-based item ids, matching the reference
      const name = items.names[idx];
      const price = items.value[idx] || 0;
      const afford = (c.gold || 0) >= price;
      return `<div class="class-card" style="display:flex;justify-content:space-between;align-items:center">
        <span>${name} <span style="opacity:.6">(${price}g)</span></span>
        <button class="btn secondary" data-buy="${idx}" data-price="${price}" ${afford ? '' : 'disabled'}>Buy</button>
      </div>`;
    }).join('');
    render(`
      <h1>${npc.name}</h1>
      <p class="sub" style="font-style:italic">"${greeting || ''}"</p>
      <p class="sub">${c.gold || 0} gold</p>
      <div id="wares">${wareRows}</div>
      <div class="error" id="shop-log">${message || ''}</div>
      <div class="btn-row"><button class="btn secondary" id="leave">Leave</button></div>
    `);
    document.getElementById('leave').addEventListener('click', () => mountDungeon());
    document.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.buy);
        const price = Number(btn.dataset.price);
        const cc = loadCharacter();
        if ((cc.gold || 0) < price) {
          render_(insufficientMsg || "You can't afford that.");
          return;
        }
        addGold(-price);
        addItemToInventory(idx, items.names[idx]);
        if (isEquippable(items, idx)) autoEquip(idx, equipSlot(items, idx));
        sfx.gold();
        render_(successMsg || 'Purchased.');
      });
    });
  }
  render_();
}

export async function showEustacia(npc) {
  const npcStrings = await loadNpcStrings();
  const greeting = (npcStrings[npc.dialogueGroup] || [])[0] || 'Welcome, traveler.';
  const quest = ensureQuestState();
  quest.metEustacia = true;
  persistQuestState();

  function render_(message) {
    const cluesHtml = quest.cluesCollected.length
      ? quest.cluesCollected.map((c) => `<div class="class-card"><strong>${CHAMPION_NAMES[c.championIdx]}:</strong> ${c.text}</div>`).join('')
      : '<div style="opacity:.6">No clues gathered yet. Speak with the champions.</div>';
    const accuseButtons = CHAMPION_NAMES.map((name, i) =>
      `<button class="btn secondary" data-accuse="${i}" style="margin:2px">${name}</button>`).join('');
    render(`
      <h1>Eustacia</h1>
      <p class="sub" style="font-style:italic">"${greeting}"</p>
      ${message ? `<p class="error">${message}</p>` : ''}
      <div class="btn-row"><button class="btn" id="heal">Rest &amp; Heal (free)</button></div>
      <div style="margin-top:12px"><strong>Clues gathered</strong></div>
      ${cluesHtml}
      ${quest.accused === null ? `<div style="margin-top:12px"><strong>Accuse the traitor</strong></div>
      <div class="btn-row" style="flex-wrap:wrap">${accuseButtons}</div>` : ''}
      <div class="btn-row"><button class="btn secondary" id="leave">Leave</button></div>
    `);
    document.getElementById('leave').addEventListener('click', () => mountDungeon());
    document.getElementById('heal').addEventListener('click', () => {
      session.livePlayer.hp = session.livePlayer.maxHp;
      if (session.livePlayer.maxMagicka) session.livePlayer.magicka = session.livePlayer.maxMagicka;
      if (session.livePlayer.maxFatigue) session.livePlayer.fatigue = session.livePlayer.maxFatigue;
      sfx.heal();
      render_('You feel fully restored.');
    });
    document.querySelectorAll('[data-accuse]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.accuse);
        const correct = accuseTraitor(quest, idx);
        persistQuestState();
        beginAmbush(correct);
        showAccusationResult(idx, correct);
      });
    });
  }
  render_();
}

export function showAccusationResult(accusedIdx, correct) {
  render(`
    <h1>${correct ? 'The Traitor Revealed!' : 'A Grave Mistake'}</h1>
    <p class="sub">${correct
      ? `You were right \u2014 ${CHAMPION_NAMES[accusedIdx]} was the traitor all along. Dawnstar is safe.`
      : `${CHAMPION_NAMES[accusedIdx]} was innocent. You've made a terrible error, and the real traitor remains free.`}</p>
    <div class="btn-row"><button class="btn" id="menu">Continue</button></div>
  `);
  correct ? sfx.victory() : sfx.defeat();
  document.getElementById('menu').addEventListener('click', () => enterCamp(NEW_GAME_START));
}

export async function showChampion(npc) {
  const data = await loadCharData();
  const npcStrings = await loadNpcStrings();
  const items = await loadItemData();
  const greeting = (npcStrings[npc.dialogueGroup] || [])[0] || '...';
  const quest = ensureQuestState();
  const champ = quest.champions[npc.championIdx];
  const c = loadCharacter();
  const row = data.classStats[c.classIndex];
  const personality = row[8]; // PER, real attribute directly from charin.json

  function render_(message) {
    const giftIdx = (c.inventory || []).findIndex((it) => items.typeGroup[it.index] === 11);
    const teachable = CHAMPION_TEACHABLE[npc.championIdx].map((skillIdx) => {
      const pairs = session.livePlayer.skillPairs;
      const level = pairs[skillIdx] ? pairs[skillIdx][0] : 0;
      const skillName = data.skillNames[skillIdx];
      const canAfford = champ.aidPoints >= 3;
      return `<button class="btn secondary" data-train="${skillIdx}" style="margin:2px" ${canAfford ? '' : 'disabled'}>${skillName} (Lv.${level})</button>`;
    }).join('');
    render(`
      <h1>${npc.name}</h1>
      <p class="sub" style="font-style:italic">"${greeting}"</p>
      <p class="sub" style="opacity:.7">Aid Points: ${champ.aidPoints}</p>
      ${message ? `<p class="error">${message}</p>` : ''}
      <div class="btn-row">
        <button class="btn secondary" id="befriend">Befriend</button>
        <button class="btn secondary" id="threaten">Threaten</button>
        <button class="btn secondary" id="gift" ${giftIdx >= 0 ? '' : 'disabled'}>Gift</button>
      </div>
      <div style="margin-top:12px"><strong>Ask to be trained (3 aid points)</strong></div>
      <div class="btn-row" style="flex-wrap:wrap">${teachable}</div>
      <div class="btn-row"><button class="btn secondary" id="leave">Leave</button></div>
    `);
    document.getElementById('leave').addEventListener('click', () => mountDungeon());
    document.getElementById('befriend').addEventListener('click', () => doAction('befriend'));
    document.getElementById('threaten').addEventListener('click', () => doAction('threaten'));
    if (giftIdx >= 0) {
      document.getElementById('gift').addEventListener('click', () => {
        const item = c.inventory[giftIdx];
        c.inventory.splice(giftIdx, 1);
        saveCharacter(c);
        const r = attemptChampionAction(quest, npc.championIdx, 'gift', 0, personality);
        persistQuestState();
        sfx.gold();
        render_(`You gave ${item.name}. ${r.clue ? 'They share a clue with you!' : `${npc.name} accepts the gift.`}`);
      });
    }
    document.querySelectorAll('[data-train]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skillIdx = Number(btn.dataset.train);
        const r = trainSkill(quest, npc.championIdx, session.livePlayer.skillPairs, skillIdx);
        persistQuestState();
        sfx.click();
        render_(r.trained ? `${data.skillNames[skillIdx]} trained: ${r.before} \u2192 ${r.after}.` : r.reason);
      });
    });
  }

  function doAction(action) {
    const speechcraftSkill = session.livePlayer.skillPairs[13] ? session.livePlayer.skillPairs[13][0] : 0;
    const r = attemptChampionAction(quest, npc.championIdx, action, speechcraftSkill, personality);
    persistQuestState();
    sfx.click();
    let msg = r.success ? `${npc.name} responds well.` : `${npc.name} is unmoved.`;
    if (r.clue) msg += ' They share a clue with you!';
    render_(msg);
  }
  render_();
}
