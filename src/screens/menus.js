import { quitGame } from '../desktop.js';
import {
  hasSavedGame, saveDifficulty, loadDifficulty, loadQuestState, loadSaveSlot, restoreSaveSlot,
  isOriginal, setOriginal,
  SAVE_SLOTS,
} from '../save.js';
import { sfx, setMuted, isMuted } from '../audio.js';
import { loadCharData, loadHelpSections, loadNpcStrings } from '../data.js';
import { resetRun, resumeGame, showDungeonSelect } from '../play.js';
import { showClassSelect } from './creation.js';
import { endScreen, siegeRunning } from '../sim/quest.js';
import { COPYRIGHT } from './splash.js';
import { session } from '../session.js';
import { settingsEntries } from '../settings.js';
import { hapticsAvailable, hapticsOn, setHaptics } from '../haptics.js';
import { describeSlot, hasManualSave, pickSlot } from '../saves.js';
import { showMenu, showPopup, showProgress, spaceSentences } from './ui.js';

const CREDITS = [
  'Game Design: Anthony Gill and Greg Gorden',
  'Art: Mark Jones',
  'Programming: Marc Ilgen, Roland Kemp',
  'Technical Director: Andrew Friedman',
  // "Studos" is the original's own typo on this screen.
  '(C) 2003 Vir2L Studos, a ZeniMax Media company. The Elder Scrolls and Vir2L are '
    + 'registered trademarks of ZeniMax Media Inc. All rights reserved.',
].join('\n');

export function showMainMenu(selected = 0) {
  session.sandbox = null; // a custom dungeon ends when its player is back at the title
  // Settings is not in the original, so it comes after its five entries.
  const items = [
    ['New Game', showClassSelect],
    ['Continue Game', showContinue],
    ['Help', () => showHelp(() => showMainMenu(2))],
    ['Credits', () => showPopup('Credits', CREDITS, () => showMainMenu(3))],
    ['Exit', showExit],
    ['Settings', () => showSettings()],
  ];
  showMenu({
    title: 'Main Menu',
    kind: 'menu',
    selected: typeof selected === 'number' ? selected : 0,
    entries: items.map(([label, onSelect]) => ({ label, onSelect })),
  });
}

function showExit() {
  const stay = () => showMainMenu(4);
  showMenu({
    title: 'Quit?',
    prompt: 'Are you sure?',
    entries: [
      { label: 'Yes', onSelect: () => showExiting(quitGame) },
      { label: 'No', onSelect: stay },
    ],
  });
}

// The copyright farewell. done: where its Exit button leads.
export function showExiting(done) {
  showPopup('Exiting', COPYRIGHT.join(' '), done, 'Exit');
}

// Settings are this port's own screen. With Original on it holds only that
// switch. selected: the id of the entry to highlight.
export function showSettings(selected = null) {
  const original = isOriginal();
  const current = loadDifficulty();
  const entries = [{
    id: 'original',
    label: `Original: ${original ? 'On' : 'Off'}`,
    onSelect: () => {
      setOriginal(!original);
      showSettings('original');
    },
  }];
  // A comfort of the device, like swiping: offered with Original on too.
  if (hapticsAvailable()) {
    entries.push({
      id: 'haptics',
      label: `Vibration: ${hapticsOn() ? 'On' : 'Off'}`,
      onSelect: () => {
        setHaptics(!hapticsOn());
        showSettings('haptics');
      },
    });
  }
  if (!original) {
    for (const [value, label] of [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]) {
      entries.push({
        id: value,
        label: `${value === current ? '●' : '○'} ${label}`,
        onSelect: () => {
          saveDifficulty(value);
          showSettings(value);
        },
      });
    }
    entries.push({
      id: 'sound',
      label: `Sound: ${isMuted() ? 'Off' : 'On'}`,
      onSelect: () => {
        setMuted(!isMuted());
        if (!isMuted()) sfx.click();
        showSettings('sound');
      },
    });
    entries.push(...settingsEntries({
      refresh: (id) => showSettings(id),
      back: (id) => () => showSettings(id),
    }));
    // Not during the siege: it would be a way out of it.
    const quest = loadQuestState();
    if (hasSavedGame() && !quest?.ended && !siegeRunning(quest)) {
      entries.push({
        id: 'browse',
        label: 'Browse Dungeons',
        onSelect: () => {
          resetRun();
          showDungeonSelect(() => showSettings('browse'));
        },
      });
    }
  }
  showMenu({
    title: 'Settings',
    prompt: original
      ? 'The game as in 2003. Turn Original off for sound, difficulty and other extras.'
      : 'Extras added by this port. Difficulty only scales the damage monsters do to you.',
    entries,
    selected: Math.max(0, entries.findIndex(({ id }) => id === (selected ?? 'original'))),
    back: () => showMainMenu(5),
    backLabel: 'Back',
  });
}

export async function showContinue() {
  // With Original off, saves in the extra slots can be continued from too.
  if (!isOriginal() && hasManualSave()) {
    pickSlot({
      mode: 'continue',
      back: () => showMainMenu(1),
      onAuto: hasSavedGame() ? continueLatest : null,
      onPick: async (n) => {
        if (!restoreSaveSlot(n)) return;
        await continueLatest();
      },
    });
    return;
  }
  await continueLatest();
}

async function continueLatest() {
  if (!hasSavedGame()) {
    showPopup(
      'Unavailable', 'No game is available for loading. Press OK to return to main menu.',
      () => showMainMenu(1),
    );
    return;
  }
  resetRun(); // continue from what is stored, not from this page's last game
  const quest = loadQuestState();
  if (quest?.ended) {
    await showFinished(quest);
    return;
  }
  if (await showProgress('Loading Game')) resumeGame();
}

// A finished game cannot be continued; only a manual save can be gone back to.
// With Original off that is any of the slots, each named.
async function showFinished(quest) {
  const { title, text } = endScreen(quest, await loadNpcStrings());
  const original = isOriginal();
  const { classNames } = await loadCharData();
  const numbers = original ? [1] : Array.from({ length: SAVE_SLOTS }, (_, i) => i + 1);
  const entries = numbers
    .map((n) => [n, loadSaveSlot(n)])
    .filter(([, slot]) => slot?.character && !slot.quest?.ended)
    .map(([n, slot]) => ({
      label: original ? 'Load saved game' : `Load ${n}: ${describeSlot(slot, classNames)}`,
      onSelect: () => {
        if (!restoreSaveSlot(n)) return;
        resetRun();
        resumeGame();
      },
    }));
  showMenu({ title, prompt: text, back: () => showMainMenu(1), entries });
}

export async function showHelp(backTo, selected = 0) {
  const sections = await loadHelpSections();
  showMenu({
    title: 'Help',
    kind: 'menu',
    selected,
    back: backTo,
    entries: sections.map((section, i) => ({
      label: section.title,
      onSelect: () => showPopup(section.title, spaceSentences(section.body), () => showHelp(backTo, i)),
    })),
  });
}
