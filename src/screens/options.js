// The in-game Options menu, with the original's entries in its order. The
// screens it leads to are in character.js and inventory.js.
import { loadSaveSlot, writeSaveSlot, restoreSaveSlot, isOriginal } from '../save.js';
import { sfx } from '../audio.js';
import { loadNpcStrings } from '../data.js';
import { session } from '../session.js';
import {
  ensureQuest, loadRun, movePlayer, persistProgress, mountDungeon, resetRun, resumeGame,
} from '../play.js';
import { CLUE_LOG_ENTRIES, canReveal, clueLog, revealScreens, revealTraitor } from '../sim/quest.js';
import { levelName } from '../sim/world.js';
import { showMainMenu, showHelp } from './menus.js';
import { showStats, showSkills, showSpellsList } from './character.js';
import { showInventory } from './inventory.js';
import { hasManualSave, pickSlot } from '../saves.js';
import { showMap } from './map.js';
import { showJournal } from './journal.js';
import { showMenu, showPopup, showProgress } from './ui.js';

export function showOptionsMenu(selected = 0) {
  const labels = [
    'Stats', 'Inventory', 'Clue Log', 'Skills', 'Spells',
    'Save Game', 'Load Game', 'Help', 'Reveal Traitor', 'Quit Game',
  ];
  // This port's extras, only with Original off.
  if (!isOriginal()) labels.splice(3, 0, 'Map', 'Journal');
  // Coming back from an entry keeps it selected.
  const from = (label) => () => showOptionsMenu(labels.indexOf(label));
  const actions = {
    Stats: () => showStats(from('Stats')),
    Inventory: () => showInventory(from('Inventory')),
    'Clue Log': () => showClueLog(from('Clue Log')),
    Map: () => showMap(),
    Journal: () => showJournal(from('Journal')),
    Skills: () => showSkills(from('Skills')),
    Spells: () => showSpellsList(from('Spells')),
    'Save Game': () => saveGameAction(from('Save Game')),
    'Load Game': () => loadGameAction(from('Load Game')),
    Help: () => showHelp(from('Help')),
    'Reveal Traitor': () => showReveal(from('Reveal Traitor')),
    'Quit Game': () => quitGameAction(from('Quit Game')),
  };
  // The accusation can be made only once.
  const used = !canReveal(ensureQuest());
  const entries = labels.map((label) => ({
    label, onSelect: actions[label], disabled: used && label === 'Reveal Traitor',
  }));
  showMenu({
    title: 'Options', kind: 'menu', entries, selected, back: () => mountDungeon(), backLabel: 'Back',
  });
}

export async function showClueLog(backTo, selected = 0) {
  const strings = await loadNpcStrings();
  showMenu({
    title: 'Clue Log',
    prompt: '\u00a0',
    back: backTo,
    selected,
    entries: CLUE_LOG_ENTRIES.map((label, i) => ({
      label,
      onSelect: () => {
        const { title, text } = clueLog(ensureQuest(), i, strings);
        showMenu({
          title, prompt: text, kind: 'message', back: backTo, ok: () => showClueLog(backTo, i),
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
    entries: screens.names.map((label, i) => ({ label, onSelect: () => accuse(i) })),
  });

  showPopup(screens.title, screens.warning, () => showMenu({
    title: screens.title,
    prompt: screens.question,
    entries: [{ label: 'Yes', onSelect: whom }, { label: 'No', onSelect: backTo }],
  }));
}

// Saving goes back to the game, as the original does.
export async function saveGameAction(backTo) {
  if (session.sandbox) {
    showPopup('Unavailable', 'Custom dungeons are not saved.', backTo);
    return;
  }
  // With Original off there are several slots to choose from.
  if (!isOriginal()) {
    pickSlot({ mode: 'save', back: backTo, onPick: (n) => saveToSlot(n) });
    return;
  }
  await saveToSlot(1);
}

async function saveToSlot(n) {
  persistProgress();
  writeSaveSlot(n);
  sfx.gold();
  if (await showProgress('Saving Game')) mountDungeon();
}

// The original loads at once. With Original off, this port asks first.
export function loadGameAction(backTo) {
  if (!isOriginal() && hasManualSave()) {
    pickSlot({ mode: 'load', back: backTo, onPick: (n) => loadFromSlot(n, backTo) });
    return;
  }
  loadFromSlot(1, backTo);
}

function loadFromSlot(n, backTo) {
  const slot = loadSaveSlot(n);
  if (!slot) {
    showPopup('Unavailable', 'No game is available for loading. Press OK to return to main menu.', backTo);
    return;
  }
  const load = async () => {
    sfx.door();
    if (!restoreSaveSlot(n)) return;
    resetRun();
    if (await showProgress('Loading Game')) resumeGame();
  };
  if (isOriginal()) {
    load();
    return;
  }
  const where = slot.progress ? ` in ${levelName(slot.progress.level)}` : '';
  showMenu({
    title: 'Load Game',
    prompt: `Load ${slot.character.name}${where}? Anything since that save will be lost.`,
    back: backTo,
    entries: [{ label: 'Load', onSelect: load }],
  });
}

export function quitGameAction(backTo) {
  showMenu({
    title: 'Quit?',
    prompt: 'Are you sure?',
    entries: [{
      label: 'Yes',
      onSelect: () => {
        persistProgress();
        resetRun();
        showMainMenu();
      },
    }, { label: 'No', onSelect: backTo }],
  });
}
