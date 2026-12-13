// The in-game Options menu, in the original's look: black header, copper body,
// bold yellow entries. The screens it leads to are in character.js and
// inventory.js.
import { loadSaveSlot, writeSaveSlot, restoreSaveSlot } from '../save.js';
import { sfx } from '../audio.js';
import { loadNpcStrings } from '../data.js';
import { session } from '../session.js';
import {
  ensureQuest, loadRun, movePlayer, persistProgress, mountDungeon, resetRun, resumeGame,
} from '../play.js';
import { CLUE_LOG_ENTRIES, canReveal, clueLog, revealScreens, revealTraitor } from '../sim/quest.js';
import { levelName } from '../sim/world.js';
import { showMainMenu, showHelpStub } from './menus.js';
import { showStats, showSkills, showSpellsList } from './character.js';
import { showInventory } from './inventory.js';
import { showMenu, showPopup } from './ui.js';

export function showOptionsMenu(selected = 0) {
  const labels = [
    'Stats', 'Inventory', 'Clue Log', 'Skills', 'Spells', 'Camp',
    'Save Game', 'Load Game', 'Help', 'Reveal Traitor', 'Quit Game',
  ];
  // Coming back from an entry keeps it selected.
  const from = (label) => () => showOptionsMenu(labels.indexOf(label));
  const actions = {
    Stats: () => showStats(from('Stats')),
    Inventory: () => showInventory(from('Inventory')),
    'Clue Log': () => showClueLog(from('Clue Log')),
    Skills: () => showSkills(from('Skills')),
    Spells: () => showSpellsList(from('Spells')),
    Camp: () => mountDungeon({ camp: true }),
    'Save Game': () => saveGameAction(from('Save Game')),
    'Load Game': () => loadGameAction(from('Load Game')),
    Help: () => showHelpStub(from('Help')),
    'Reveal Traitor': () => showReveal(from('Reveal Traitor')),
    'Quit Game': () => quitGameAction(from('Quit Game')),
  };
  // The accusation can be made only once.
  const used = !canReveal(ensureQuest());
  const entries = labels.map((label) => ({
    label, onSelect: actions[label], disabled: used && label === 'Reveal Traitor',
  }));
  showMenu({ title: 'Options', entries, selected, back: () => mountDungeon() });
}

export async function showClueLog(backTo, selected = 0) {
  const strings = await loadNpcStrings();
  showMenu({
    title: 'Clue Log',
    back: backTo,
    selected,
    entries: CLUE_LOG_ENTRIES.map((label, i) => ({
      label,
      onSelect: () => {
        const { title, text } = clueLog(ensureQuest(), i, strings);
        showMenu({
          title,
          prompt: text,
          back: backTo,
          backLabel: 'Cancel',
          entries: [{ label: 'OK', onSelect: () => showClueLog(backTo, i) }],
        });
      },
    })),
  });
}

// Warning, Yes or No, then the name. There is no taking it back.
export async function showReveal(backTo) {
  const [strings] = await Promise.all([loadNpcStrings(), loadRun()]);
  const screens = revealScreens(strings);

  const accuse = (champion) => {
    const { quest, player, world } = session;
    const result = revealTraitor(quest, champion, player, world.data.items, strings);
    if (!result) {
      backTo();
      return;
    }
    movePlayer(result.pos);
    // The game stays paused until this is answered.
    showPopup(result.title, result.text, () => mountDungeon());
  };

  const whom = () => showMenu({
    title: screens.title,
    prompt: screens.whom,
    back: backTo,
    backLabel: 'Cancel',
    entries: screens.names.map((label, i) => ({ label, onSelect: () => accuse(i) })),
  });

  showPopup(screens.title, screens.warning, () => showMenu({
    title: screens.title,
    prompt: screens.question,
    back: backTo,
    backLabel: 'No',
    entries: [{ label: 'Yes', onSelect: whom }],
  }));
}

export function saveGameAction(backTo) {
  persistProgress();
  writeSaveSlot();
  sfx.gold();
  showPopup('Save Game', 'Game saved.', backTo);
}

export function loadGameAction(backTo) {
  const slot = loadSaveSlot();
  const where = slot && slot.progress ? ` in ${levelName(slot.progress.level)}` : '';
  showMenu({
    title: 'Load Game',
    prompt: slot
      ? `Load ${slot.character.name}${where}? Anything since that save will be lost.`
      : 'No saved game found.',
    back: backTo,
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

export function quitGameAction(backTo) {
  showMenu({
    title: 'Quit Game',
    prompt: 'Return to the main menu? Your progress is already saved.',
    back: backTo,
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
