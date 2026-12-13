// The people of the camp and the champions.
import { sfx } from '../audio.js';
import { attemptChampionAction, trainSkill, accuseTraitor, CHAMPION_NAMES, CHAMPION_TEACHABLE } from '../quest.js';
import { loadCharData, loadItemData, loadNpcStrings } from '../data.js';
import { render, ensureQuestState, persistQuestState, session } from '../session.js';
import { enterCamp, mountDungeon, beginAmbush, persistProgress } from '../play.js';
import { NEW_GAME_START } from '../sim/world.js';
import { CATEGORY, categoryOf, itemName, removeItem } from '../sim/inventory.js';
import { cureAllAilments } from '../sim/effects.js';
import { SHOP_MESSAGES, buy, sell, sellList, shopStock } from '../sim/shop.js';
import { escapeHtml, showMenu, showPopup } from './ui.js';

const leave = () => mountDungeon();
const speech = (text) => `<p><em>"${escapeHtml(text)}"</em></p>`;

export async function showShop(npc) {
  const [items, npcStrings] = await Promise.all([loadItemData(), loadNpcStrings()]);
  const lines = npcStrings[npc.dialogueGroup] || [];
  const { player } = session;
  const gold = () => `Your gold: ${player.gold}`;

  function menu(selected = 0) {
    showMenu({
      title: npc.name,
      html: `${speech(lines[0] || '')}<p>${gold()}</p>`,
      selected,
      back: leave,
      backLabel: 'Cancel',
      entries: [{ label: 'Buy', onSelect: () => buyList() }, { label: 'Sell', onSelect: () => sellMenu() }],
    });
  }

  // A result goes back to the shop's menu.
  const tell = (text, selected) => showPopup(npc.name, text, () => menu(selected));

  function buyList() {
    showMenu({
      title: npc.name,
      prompt: `Buy What? ${gold()}`,
      back: () => menu(0),
      entries: shopStock(npc.wares, items).map(({ id, name, price }) => ({
        label: `${name} (${price})`,
        onSelect: () => {
          const result = buy(player, npc.wares, id, items, lines);
          if (result.bought) {
            sfx.gold();
            persistProgress();
          }
          tell(result.message || (result.bought ? 'Purchased.' : "You can't afford that."), 0);
        },
      })),
    });
  }

  function sold(result) {
    if (result.sold) {
      sfx.gold();
      persistProgress();
    }
    tell(result.message, 1);
  }

  function sellMenu() {
    const list = sellList(player, items);
    if (!list.length) {
      tell(SHOP_MESSAGES.nothing, 1);
      return;
    }
    showMenu({
      title: npc.name,
      prompt: `Sell What? ${gold()}`,
      back: () => menu(1),
      entries: list.map(({ slot, label }) => ({
        label,
        onSelect: () => {
          const result = sell(player, slot, items);
          if (result.reason !== 'confirm') {
            sold(result);
            return;
          }
          showMenu({
            title: 'Confirm',
            prompt: result.message,
            back: sellMenu,
            backLabel: 'No',
            entries: [{ label: 'Yes', onSelect: () => sold(sell(player, slot, items, { confirmed: true })) }],
          });
        },
      })),
    });
  }

  menu();
}

export async function showEustacia(npc) {
  const npcStrings = await loadNpcStrings();
  const greeting = (npcStrings[npc.dialogueGroup] || [])[0] || 'Welcome, traveler.';
  const quest = ensureQuestState();
  quest.metEustacia = true;
  persistQuestState();
  const { player } = session;

  function render_(message = '', selected = 0) {
    const cluesHtml = quest.cluesCollected.length
      ? quest.cluesCollected.map((c) => `<p><strong>${CHAMPION_NAMES[c.championIdx]}:</strong> ${escapeHtml(c.text)}</p>`).join('')
      : '<p>No clues gathered yet. Speak with the champions.</p>';
    const accusations = quest.accused === null ? CHAMPION_NAMES.map((name, idx) => ({
      label: `Accuse ${name}`,
      onSelect: () => {
        const correct = accuseTraitor(quest, idx);
        persistQuestState();
        beginAmbush(correct);
        showAccusationResult(idx, correct);
      },
    })) : [];
    const heal = (change, said, at) => () => {
      change();
      persistProgress();
      sfx.heal();
      render_(said, at);
    };
    showMenu({
      title: 'Eustacia',
      html: `${speech(greeting)}
        ${message ? `<p role="status"><strong>${escapeHtml(message)}</strong></p>` : ''}
        <h2>Clues gathered</h2>${cluesHtml}`,
      selected,
      back: leave,
      backLabel: 'Cancel',
      entries: [
        {
          label: 'Cure',
          onSelect: heal(() => cureAllAilments(player), npcStrings[npc.dialogueGroup]?.[9] || 'Your ailments are gone.', 0),
        },
        {
          label: 'Recovery',
          // Health and magicka only; fatigue comes back by itself.
          onSelect: heal(() => Object.assign(player, { hp: player.maxHp, magicka: player.maxMagicka }),
            npcStrings[npc.dialogueGroup]?.[12] || 'You feel restored.', 1),
        },
        ...accusations,
      ],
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
  const [data, npcStrings, items] = await Promise.all([loadCharData(), loadNpcStrings(), loadItemData()]);
  const greeting = (npcStrings[npc.dialogueGroup] || [])[0] || '...';
  const quest = ensureQuestState();
  const champ = quest.champions[npc.championIdx];
  const { player } = session;
  const personality = player.attrs[6]; // PER

  function render_(message = '', selected = 0) {
    const giftSlot = player.inventory.findIndex((e) => categoryOf(items, e.id) === CATEGORY.GIFT);
    const act = (action, at) => () => {
      const r = attemptChampionAction(quest, npc.championIdx, action, player.skillPairs[13][0], personality);
      persistQuestState();
      let said = r.success ? `${npc.name} responds well.` : `${npc.name} is unmoved.`;
      if (r.clue) said += ' They share a clue with you!';
      render_(said, at);
    };
    const give = () => {
      const { id } = removeItem(player, giftSlot);
      const r = attemptChampionAction(quest, npc.championIdx, 'gift', 0, personality);
      persistQuestState();
      persistProgress();
      sfx.gold();
      render_(`You gave ${itemName(items, id)}. ${r.clue ? 'They share a clue with you!' : `${npc.name} accepts the gift.`}`, 2);
    };
    const train = CHAMPION_TEACHABLE[npc.championIdx].map((skill, i) => ({
      label: `Train ${data.skillNames[skill]} (${player.skillPairs[skill][0]})`,
      disabled: champ.aidPoints < 3,
      onSelect: () => {
        const r = trainSkill(quest, npc.championIdx, player.skillPairs, skill);
        persistQuestState();
        persistProgress();
        render_(r.trained ? `${data.skillNames[skill]} trained: ${r.before} to ${r.after}.` : r.reason, 3 + i);
      },
    }));
    showMenu({
      title: npc.name,
      html: `${speech(greeting)}<p>Aid: ${champ.aidPoints} (training costs 3)</p>
        ${message ? `<p role="status"><strong>${escapeHtml(message)}</strong></p>` : ''}`,
      selected,
      back: leave,
      backLabel: 'Cancel',
      entries: [
        { label: 'Befriend', onSelect: act('befriend', 0) },
        { label: 'Threaten', onSelect: act('threaten', 1) },
        {
          label: giftSlot >= 0 ? `Give ${itemName(items, player.inventory[giftSlot].id)}` : 'Give (no gifts)',
          disabled: giftSlot < 0,
          onSelect: give,
        },
        ...train,
      ],
    });
  }
  render_();
}
