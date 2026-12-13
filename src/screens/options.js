// The in-game Options menu, in the original's look: black header, copper body,
// bold yellow entries. The screens it leads to are in character.js and
// inventory.js.
import { loadSaveSlot, writeSaveSlot, restoreSaveSlot } from '../save.js';
import { sfx } from '../audio.js';
import { persistQuestState } from '../session.js';
import { persistProgress, mountDungeon, resetRun, resumeGame } from '../play.js';
import { levelName } from '../sim/world.js';
import { showMainMenu, showHelpStub } from './menus.js';
import { showStats, showSkills, showSpellsList } from './character.js';
import { showInventory } from './inventory.js';
import { showMenu, showPopup } from './ui.js';

export function showOptionsMenu(selected = 0) {
  // Coming back from an entry keeps it selected.
  const from = (i) => () => showOptionsMenu(i);
  const entries = [
    ['Stats', () => showStats(from(0))],
    ['Inventory', () => showInventory(from(1))],
    ['Skills', () => showSkills(from(2))],
    ['Spells', () => showSpellsList(from(3))],
    ['Camp', () => mountDungeon({ camp: true })],
    ['Save Game', saveGameAction],
    ['Load Game', loadGameAction],
    ['Help', () => showHelpStub(from(7))],
    ['Quit Game', quitGameAction],
  ].map(([label, onSelect]) => ({ label, onSelect }));
  showMenu({ title: 'Options', entries, selected, back: () => mountDungeon() });
}

export function saveGameAction() {
  persistProgress();
  persistQuestState();
  writeSaveSlot();
  sfx.gold();
  showPopup('Save Game', 'Game saved.', () => showOptionsMenu(5));
}

export function loadGameAction() {
  const slot = loadSaveSlot();
  const where = slot && slot.progress ? ` in ${levelName(slot.progress.level)}` : '';
  showMenu({
    title: 'Load Game',
    prompt: slot
      ? `Load ${slot.character.name}${where}? Anything since that save will be lost.`
      : 'No saved game found.',
    back: () => showOptionsMenu(6),
    entries: slot ? [{
      label: 'Load',
      onSelect: () => {
        sfx.door();
        if (!restoreSaveSlot()) return;
        resetRun();
        resumeGame();
      },
    }] : [],
  });
}

export function quitGameAction() {
  showMenu({
    title: 'Quit Game',
    prompt: 'Return to the main menu? Your progress is already saved.',
    back: () => showOptionsMenu(8),
    entries: [{
      label: 'Quit',
      onSelect: () => {
        persistProgress();
        resetRun();
        showMainMenu();
      },
    }],
  });
}
