import {
  hasSavedGame, saveDifficulty, loadDifficulty, loadQuestState, loadSaveSlot, restoreSaveSlot,
} from '../save.js';
import { sfx, setMuted, isMuted } from '../audio.js';
import { loadHelpSections, loadNpcStrings } from '../data.js';
import { resetRun, resumeGame, showDungeonSelect } from '../play.js';
import { showClassSelect } from './creation.js';
import { endScreen } from '../sim/quest.js';
import { COPYRIGHT } from './splash.js';
import { showMenu, showPopup, showProgress } from './ui.js';

const CREDITS = [
  'Game Design: Anthony Gill and Greg Gorden',
  'Art: Mark Jones',
  'Programming: Marc Ilgen, Roland Kemp',
  'Technical Director: Andrew Friedman',
  '(C) 2003 Vir2L Studios, a ZeniMax Media company. The Elder Scrolls and Vir2L are '
    + 'registered trademarks of ZeniMax Media Inc. All rights reserved.',
].join('\n');

export function showMainMenu(selected = 0) {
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
      { label: 'Yes', onSelect: () => showExiting(() => { window.location.href = 'index.html'; }) },
      { label: 'No', onSelect: stay },
    ],
  });
}

// The copyright farewell. done: where its Exit button leads.
export function showExiting(done) {
  showPopup('Exiting', COPYRIGHT.join(' '), done, 'Exit');
}

// Everything here was added for this port.
export function showSettings(selected = null) {
  const current = loadDifficulty();
  const levels = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];
  const entries = levels.map(([value, label], i) => ({
    label: `${value === current ? '●' : '○'} ${label}`,
    onSelect: () => {
      saveDifficulty(value);
      showSettings(i);
    },
  }));
  entries.push({
    label: `Sound: ${isMuted() ? 'Off' : 'On'}`,
    onSelect: () => {
      setMuted(!isMuted());
      if (!isMuted()) sfx.click();
      showSettings(3);
    },
  });
  if (hasSavedGame() && !loadQuestState()?.ended) {
    entries.push({
      label: 'Browse Dungeons',
      onSelect: () => {
        resetRun();
        showDungeonSelect(() => showSettings(4));
      },
    });
  }
  showMenu({
    title: 'Settings',
    prompt: 'Difficulty only scales the damage monsters do to you. Normal is the original.',
    entries,
    selected: selected ?? levels.findIndex(([value]) => value === current),
    back: () => showMainMenu(5),
    backLabel: 'Back',
  });
}

export async function showContinue() {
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

// A finished game cannot be continued; only the manual save can be gone back to.
async function showFinished(quest) {
  const { title, text } = endScreen(quest, await loadNpcStrings());
  const slot = loadSaveSlot();
  showMenu({
    title,
    prompt: text,
    back: () => showMainMenu(1),
    entries: slot?.character && !slot.quest?.ended ? [{
      label: 'Load saved game',
      onSelect: () => {
        if (!restoreSaveSlot()) return;
        resetRun();
        resumeGame();
      },
    }] : [],
  });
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
      onSelect: () => showPopup(section.title, section.body, () => showHelp(backTo, i)),
    })),
  });
}
