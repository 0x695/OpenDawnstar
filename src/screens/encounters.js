// The screens a dungeon can open: a chest, death, and how the final waves end.
// Fighting happens in the dungeon view itself (sim/step.js).
import { saveCharacter, loadCharacter, addItemToInventory, addGold, autoEquip } from '../save.js';
import { isEquippable, equipSlot, SLOT_NAMES } from '../items.js';
import { sfx } from '../audio.js';
import { loadItemData } from '../data.js';
import { render, session } from '../session.js';
import { enterCamp, persistProgress, mountDungeon, endSpellEffects } from '../play.js';
import { showMainMenu } from './menus.js';
import { RETURN_POINT } from '../sim/world.js';

export async function showGameOver() {
  // Real mechanic, confirmed on https://en.uesp.net/wiki/Dawnstar:Getting_Started:
  // "monsters and thieves have looted your dead body for every unequipped
  // item in your inventory, Gift Items excluded... unless they were
  // equipped when you died." Equipped gear is untouched (separate array);
  // among carried-but-unequipped items, only Gift Items (typeGroup 11)
  // survive.
  const items = await loadItemData();
  endSpellEffects();
  const c = loadCharacter();
  let lostCount = 0;
  if (c) {
    const kept = (c.inventory || []).filter((it) => {
      const isGift = items.typeGroup[it.index] === 11;
      if (!isGift) lostCount++;
      return isGift;
    });
    c.inventory = kept;
    saveCharacter(c);
  }
  // Save the wake-up straight away, so closing the page here changes nothing.
  // Dead monsters, opened chests and the camp mark all survive death.
  session.livePlayer.hp = session.livePlayer.maxHp;
  if (session.livePlayer.maxMagicka) session.livePlayer.magicka = session.livePlayer.maxMagicka;
  if (session.livePlayer.maxFatigue) session.livePlayer.fatigue = session.livePlayer.maxFatigue;
  session.pos = { ...RETURN_POINT };
  // StarFrost, ailments and buffs do not survive death.
  Object.assign(session.livePlayer, {
    ailments: 0, safeCamping: false, increaseHarm: false, increaseArmor: false, starFrost: false,
  });
  persistProgress();
  render(`
    <h1>You have fallen</h1>
    <p class="sub">A scout found you, but not before someone picked over your corpse. At least you are healthy now.</p>
    ${lostCount > 0 ? `<p class="sub" style="opacity:.75">You lost ${lostCount} unequipped item${lostCount === 1 ? '' : 's'} to looters. Equipped gear and Gift Items were safe.</p>` : ''}
    <div class="btn-row"><button class="btn" id="menu">Continue</button></div>
  `);
  // You wake up in front of Eustacia in Dawnstar, not the main menu.
  document.getElementById('menu').addEventListener('click', () => enterCamp());
}

export function showVictory() {
  render(`
    <h1>Victory</h1>
    <p class="sub">The last of the attackers has fallen. Dawnstar is saved.</p>
    <div class="btn-row"><button class="btn" id="continue">Continue</button></div>
  `);
  document.getElementById('continue').addEventListener('click', () => enterCamp());
}

export function showOverrun() {
  render(`
    <h1>Dawnstar is overrun</h1>
    <p class="sub">Too many attackers got into the town. The survivors drive them off, and Eustacia waits to hear your accusation again.</p>
    <div class="btn-row"><button class="btn" id="menu">Continue</button></div>
  `);
  document.getElementById('menu').addEventListener('click', () => showMainMenu());
}

export async function showChest(chest) {
  const items = await loadItemData();
  const idx = chest.itemIndex;
  const name = items.names[idx];
  const value = items.value[idx] || 0;
  chest.opened = true;
  addItemToInventory(idx, name);
  addGold(value);
  sfx.chest();
  if (value) setTimeout(() => sfx.gold(), 120);
  persistProgress();
  let equipMsg = '';
  if (isEquippable(items, idx)) {
    const slot = equipSlot(items, idx);
    autoEquip(idx, slot);
    equipMsg = ` Equipped to ${SLOT_NAMES[slot]}.`;
  }
  render(`
    <h1>Chest</h1>
    <p class="sub">You found <strong>${name}</strong>${value ? ` (worth ${value} gold)` : ''}.${equipMsg}</p>
    <div class="btn-row"><button class="btn" id="continue">Continue</button></div>
  `);
  document.getElementById('continue').addEventListener('click', () => mountDungeon());
}
