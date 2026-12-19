// The people of the camp and the champions.
import { track } from '../achievements.js';
import { sfx } from '../audio.js';
import { loadCharData, loadItemData, loadNpcStrings } from '../data.js';
import { session } from '../session.js';
import { mountDungeon, movePlayer, persistProgress, rollDie } from '../play.js';
import { gainSkillExp } from '../sim/advance.js';
import { itemList } from '../sim/inventory.js';
import {
  ASK_TOPICS, CHAMPION_NAMES, NOTHING_TO_GIVE, SPEECHCRAFT,
  ask, askRefusal, askTargets, befriend, championGreeting, championWarp, eustaciaCure,
  eustaciaGreeting, eustaciaRecover, eustaciaRumor, give, threaten, train, trainChoices,
  warpDestinations, warpToChampion, warpToLastLocation,
} from '../sim/quest.js';
import { SHOP_MESSAGES, buy, sell, sellList, shopStock } from '../sim/shop.js';
import { showMenu, showPopup } from './ui.js';

const leave = () => mountDungeon();

export async function showShop(npc) {
  const [items, npcStrings] = await Promise.all([loadItemData(), loadNpcStrings()]);
  const lines = npcStrings[npc.dialogueGroup] || [];
  const { player } = session;
  const gold = () => `Your gold: ${player.gold}`;

  function menu(selected = 0) {
    showMenu({
      title: npc.name,
      prompt: gold(),
      selected,
      back: leave,
      entries: [{ label: 'Buy', onSelect: () => buyList() }, { label: 'Sell', onSelect: () => sellMenu() }],
    });
  }

  // A result goes back to the shop's menu.
  const tell = (text, selected) => showPopup(npc.name, text, () => menu(selected));

  function buyList() {
    showMenu({
      title: npc.name,
      prompt: 'Buy What?',
      back: () => menu(0),
      entries: shopStock(npc.wares, items).map(({ id, name, price }) => ({
        label: `${name} (${price})`,
        onSelect: () => {
          const result = buy(player, npc.wares, id, items, lines);
          if (result.bought) {
            sfx.gold();
            track({ type: 'shopBuy', shop: npc.id });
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
      prompt: 'Sell What?',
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
            title: npc.name,
            prompt: result.message,
            entries: [
              { label: 'No', onSelect: sellMenu },
              { label: 'Yes', onSelect: () => sold(sell(player, slot, items, { confirmed: true })) },
            ],
          });
        },
      })),
    });
  }

  // The greeting comes first, then the menu.
  if (lines[0]) showPopup(npc.name, lines[0], () => menu());
  else menu();
}

export async function showEustacia(npc) {
  const strings = await loadNpcStrings();
  const { player, quest, world } = session;

  function menu(selected = 0) {
    const entries = [
      ['Rumors', () => tell(eustaciaRumor(quest, strings, rollDie), 0)],
      ['Cure', () => {
        sfx.heal();
        tell(eustaciaCure(player, strings), 1);
      }],
      ['Warp', warpList],
      ['Recovery', () => {
        sfx.heal();
        tell(eustaciaRecover(player, strings), 3);
      }],
    ].map(([label, onSelect]) => ({ label, onSelect }));
    showMenu({ title: npc.name, prompt: 'Welcome', entries, selected, back: leave });
  }

  // Saves what the action changed; OK returns to her menu.
  function tell(text, selected, next = () => menu(selected)) {
    persistProgress();
    showPopup(npc.name, text, next);
  }

  function warpList() {
    showMenu({
      title: npc.name,
      prompt: 'Warp where?',
      back: () => menu(2),
      entries: warpDestinations(quest).map(({ id, label }) => ({
        label,
        onSelect: () => {
          if (id !== 'last') {
            sfx.door();
            movePlayer(warpToChampion(world, id));
            leave();
            return;
          }
          const { text, pos } = warpToLastLocation(player, strings);
          if (!pos) {
            tell(text, 2);
            return;
          }
          movePlayer(pos);
          sfx.door();
          tell(text, 2, leave);
        },
      })),
    });
  }

  const greeting = eustaciaGreeting(quest, player, strings);
  persistProgress();
  if (greeting) showPopup(npc.name, greeting, () => menu());
  else menu();
}

export async function showChampion(npc) {
  const [data, strings, items] = await Promise.all([loadCharData(), loadNpcStrings(), loadItemData()]);
  const { player, quest } = session;
  const champion = npc.championIdx;

  function menu(selected = 0) {
    const entries = [
      ['Train', trainList],
      ['Give', giveList],
      ['Befriend', () => persuade(befriend, 2)],
      ['Threaten', () => persuade(threaten, 3)],
      ['Ask a question', askWhat],
      ['Warp', warp],
    ].map(([label, onSelect]) => ({ label, onSelect }));
    showMenu({
      title: npc.name,
      prompt: `Aid: ${quest.champions[champion].aid}`,
      entries,
      selected,
      back: leave,
    });
  }

  // Saves what the action changed; OK returns to the menu.
  function tell(text, selected) {
    persistProgress();
    showPopup(npc.name, text, () => menu(selected));
  }

  // A "... What?" list; Cancel goes back.
  const choose = (prompt, entries, back) => (
    showMenu({ title: npc.name, prompt, entries, back })
  );

  function persuade(action, selected) {
    const result = action(quest, champion, player, strings, rollDie);
    if (result.speechcraftXp) gainSkillExp(player, SPEECHCRAFT, result.speechcraftXp);
    if (action === befriend && result.outcome >= 2) track({ type: 'befriend' });
    tell(result.text, selected);
  }

  function trainList() {
    const entries = trainChoices(champion, player, data.skillNames).map(({ skill, label }) => ({
      label,
      onSelect: () => {
        const result = train(quest, champion, skill, player, strings, data.skillNames);
        if (result.trained) sfx.levelUp();
        tell(result.text, 0);
      },
    }));
    choose('Train What?', entries, () => menu(0));
  }

  function giveList() {
    const carried = itemList(player, items);
    if (!carried.length) {
      tell(NOTHING_TO_GIVE, 1);
      return;
    }
    // The original writes "E:" with no space here, unlike the inventory list.
    const entries = carried.map(({ slot, name, equipped }) => ({
      label: `${equipped ? 'E:' : ''}${name}`,
      onSelect: () => {
        const result = give(quest, champion, slot, player, items, strings);
        if (result.given) sfx.gold();
        tell(result.text, 1);
      },
    }));
    choose('Give What?', entries, () => menu(1));
  }

  function askWhat() {
    const refusal = askRefusal(quest, champion, strings);
    if (refusal !== null) {
      tell(refusal, 4);
      return;
    }
    const entries = ASK_TOPICS.map((label, what) => ({ label, onSelect: () => askWhom(what) }));
    choose('Ask about what?', entries, () => menu(4));
  }

  function askWhom(what) {
    const entries = askTargets(champion).map((target, whom) => ({
      label: CHAMPION_NAMES[target],
      onSelect: () => tell(ask(quest, champion, what, whom, strings, rollDie).text, 4),
    }));
    choose('Ask about whom?', entries, askWhat);
  }

  function warp() {
    showMenu({
      title: npc.name,
      prompt: 'Warp to camp',
      back: () => menu(5),
      entries: [{
        label: 'Yes',
        onSelect: () => {
          sfx.door();
          movePlayer(championWarp());
          leave();
        },
      }, { label: 'No', onSelect: () => menu(5) }],
    });
  }

  const greeting = championGreeting(quest, champion, strings, rollDie);
  persistProgress();
  showPopup(npc.name, greeting, () => menu());
}
