// The pack: the list, one item's details, and what can be done with it.
import { loadItemData, loadSpellData } from '../data.js';
import { session } from '../session.js';
import { loadRun, persistProgress, leaveView, mountDungeon, rollDie } from '../play.js';
import { sfx } from '../audio.js';
import { isOriginal } from '../save.js';
import {
  ITEM, dropItem, equipItem, itemDetail, itemList, itemName, learnSpell, unequipItem,
} from '../sim/inventory.js';
import { AILMENT_NAMES } from '../sim/effects.js';
import { useInventoryItem } from '../sim/step.js';
import { compareToEquipped, SORT_MODES, sortPack } from '../sim/compare.js';
import { getSetting, setSetting } from '../settings.js';
import { escapeHtml, showMenu } from './ui.js';

const SORT_LABELS = { name: 'Name', type: 'Type', value: 'Value' };
const ACTION_LABELS = { drop: 'Drop', equip: 'Equip', unequip: 'Unequip', learn: 'Learn', use: 'Use' };

export async function showInventory(backTo, selected = 0, note = '') {
  const [items] = await Promise.all([loadItemData(), loadRun()]);
  const { player } = session;
  showMenu({
    title: 'Inventory',
    prompt: `Your gold: ${player.gold}`,
    // What just happened is this port's line; the original only shows the list.
    html: note && !isOriginal() ? `<p class="og-footer" role="status">${escapeHtml(note)}</p>` : '',
    back: backTo,
    selected,
    entries: [
      ...itemList(player, items).map(({ slot, label }) => ({
        label,
        onSelect: () => showItem(backTo, slot),
      })),
      // Not in the original: reorders the pack, so it stays off with Original on.
      ...(isOriginal() || player.inventory.length < 2 ? [] : [{
        label: 'Sort by ' + SORT_LABELS[getSetting('sortMode', 'name')],
        onSelect: () => {
          const mode = getSetting('sortMode', 'name'); // the next tap sorts by the following one
          setSetting('sortMode', SORT_MODES[(SORT_MODES.indexOf(mode) + 1) % SORT_MODES.length]);
          sortPack(player, items, mode);
          persistProgress();
          showInventory(backTo, player.inventory.length, 'Sorted by ' + SORT_LABELS[mode].toLowerCase() + '.');
        },
      }]),
    ],
  });
}

async function showItem(backTo, slot) {
  const [items, spells] = await Promise.all([loadItemData(), loadSpellData()]);
  const detail = itemDetail(session.player, slot, items, spells);
  if (!detail) {
    showInventory(backTo);
    return;
  }
  showMenu({
    title: 'Item',
    prompt: [
      ...detail.lines,
      ...(detail.equipped && !isOriginal() ? ['Equipped.'] : []),
      ...(isOriginal() ? [] : compareToEquipped(session.player, slot, items)?.lines ?? []),
    ].join('\n'),
    back: () => showInventory(backTo, slot),
    entries: detail.actions.map((action) => ({
      label: ACTION_LABELS[action],
      onSelect: () => act(backTo, slot, action, items, spells),
    })),
  });
}

function act(backTo, slot, action, items, spells) {
  const { player, world, sim } = session;
  const { id } = player.inventory[slot];
  const name = itemName(items, id);
  let note = '';

  if (action === 'use') {
    sim.pos = session.pos;
    const result = useInventoryItem(sim, slot, rollDie);
    if (!result) return;
    session.pos = sim.pos;
    persistProgress();
    const types = result.events.map((e) => e.type);
    if (types.includes('warp')) {
      sfx.door();
      mountDungeon();
      return;
    }
    if (types.includes('victory')) {
      leaveView({ ending: 'victory' });
      return;
    }
    note = useNote(id, name, result.events);
  } else if (action === 'drop') {
    dropItem(player, slot, world.level(session.pos.level), session.pos);
    note = id === ITEM.DAEDRIC_WEAPON ? `The ${name} vanishes.` : `You drop the ${name}.`;
  } else if (action === 'equip') {
    equipItem(player, slot, items);
    note = `${name} equipped.`;
  } else if (action === 'unequip') {
    unequipItem(player, slot);
    note = `${name} unequipped.`;
  } else if (action === 'learn') {
    const spellId = learnSpell(player, slot, items, spells);
    if (spellId) note = `You learn ${spells[spellId - 1].name}.`;
  }
  persistProgress();
  showInventory(backTo, slot, note);
}

function useNote(id, name, events) {
  const killed = events.find((e) => e.type === 'monsterKilled');
  if (killed) return `${killed.monster.name} is dead!`;
  const cured = events.find((e) => e.type === 'ailmentCured');
  if (cured) return `${AILMENT_NAMES[cured.id - 1]} is cured.`;
  if ([ITEM.AILMENT_OINTMENT, ITEM.WINTERS_CHILL, ITEM.WINTERS_FURY, ITEM.ETERNAL_ICE].includes(id)) {
    return 'Nothing happens.';
  }
  return `You use the ${name}.`;
}
