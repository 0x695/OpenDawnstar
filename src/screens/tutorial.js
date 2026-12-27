// A short, skippable tutorial of phone-screen popups (Phase 2 extra). Offered
// on the first New Game with Original off; replayable from Settings.
import { getSetting, registerSettingsEntries, setSetting } from '../settings.js';
import { isOriginal } from '../save.js';
import { getBindings, keyName } from '../controls.js';
import { showMenu } from './ui.js';
import { isTouchUi } from '../platform.js';

// The text names the keys the player has bound (the defaults unless changed).
const keysOf = (id) => getBindings()[id].map(keyName).join(' or ');
const TOUCH_PAGES = [
  ['Moving', 'The arrows below the view walk, step back, turn and strafe. Hold one to keep going. Or swipe on the view: up and down to walk, left and right to turn.'],
  ['Attack and use', 'The middle button, or a tap on the view, acts on what is ahead: it attacks, opens chests and talks to people.'],
  ['Spells', 'Cast casts your spell, Spell picks the next one. Spells cost magicka; learn more from scrolls.'],
  ['Camp', 'Camp makes you rest and manage your pack. Monsters stay away only inside the camp.'],
  ['Options', 'Options, or the Back button on Android, opens inventory, character and spells. Hold an icon to see what it does.'],
];
export const tutorialPages = () => (isTouchUi() ? TOUCH_PAGES : [
  ['Moving', `${keysOf('forward')} walks forward, ${keysOf('back')} steps back. ${keysOf('left')} and ${keysOf('right')} turn, ${keysOf('strafeLeft')} and ${keysOf('strafeRight')} strafe. On a phone use the arrow pad below the screen.`],
  ['Attack and use', `${keysOf('attack')} attacks what is ahead; ${keysOf('act')} acts on it, opening chests and talking to people. Tap the icons on the bottom panel too.`],
  ['Spells', `${keysOf('cast')} casts your spell, ${keysOf('cycle')} picks the next one. Spells cost magicka; learn more from scrolls.`],
  ['Camp', `${keysOf('camp')} makes camp to rest and manage your pack. Monsters stay away only inside the camp.`],
  ['Options', `${keysOf('options')} opens Options: inventory, character and spells. Hold an icon to see what it does.`],
]);
export const TUTORIAL_PAGES = tutorialPages();

// done runs after the last page, or at once if the player skips.
export function showTutorial(done, page = 0) {
  setSetting('tutorialSeen', true);
  const pages = tutorialPages();
  const [title, text] = pages[page];
  const last = page === pages.length - 1;
  showMenu({
    title: `Tutorial ${page + 1}/${pages.length}`,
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
