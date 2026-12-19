// A short, skippable tutorial of phone-screen popups (Phase 2 extra). Offered
// on the first New Game with Original off; replayable from Settings.
import { getSetting, registerSettingsEntries, setSetting } from '../settings.js';
import { isOriginal } from '../save.js';
import { showMenu } from './ui.js';

export const TUTORIAL_PAGES = [
  ['Moving', 'Up/Down or W/S walk, Left/Right or A/D turn, Q/E strafe. On a phone use the arrow pad below the screen.'],
  ['Attack and use', 'Space or 1 attacks what is ahead, or opens chests and talks to people. Tap the icons on the bottom panel too.'],
  ['Spells', '3 or F casts your spell, 5 or R picks the next one. Spells cost magicka; learn more from scrolls.'],
  ['Camp', '0 or C makes camp to rest and manage your pack. Monsters stay away only inside the camp.'],
  ['Options', 'O opens Options: inventory, character and spells. Hold an icon to see what it does.'],
];

// done runs after the last page, or at once if the player skips.
export function showTutorial(done, page = 0) {
  setSetting('tutorialSeen', true);
  const [title, text] = TUTORIAL_PAGES[page];
  const last = page === TUTORIAL_PAGES.length - 1;
  showMenu({
    title: `Tutorial ${page + 1}/${TUTORIAL_PAGES.length}`,
    prompt: `${title}\n${text}`,
    kind: 'message',
    ok: () => (last ? done() : showTutorial(done, page + 1)),
    okLabel: last ? 'Done' : 'Next',
    back: done,
    backLabel: 'Skip',
  });
}

// Asked once, before the first adventure. next() continues into the game.
export function offerTutorial(next) {
  if (isOriginal() || getSetting('tutorialSeen', false)) { next(); return; }
  showMenu({
    title: 'Tutorial',
    prompt: 'Would you like a short tutorial on the controls?',
    kind: 'list',
    entries: [
      { label: 'Yes', onSelect: () => showTutorial(next) },
      { label: 'No, skip', onSelect: () => { setSetting('tutorialSeen', true); next(); } },
    ],
  });
}

registerSettingsEntries(({ refresh }) => [{
  id: 'tutorial',
  label: 'Replay Tutorial',
  onSelect: () => showTutorial(() => refresh('tutorial')),
}]);
