// The start-up sequence: the title card over a loading bar (at least 4 s), the
// Vir2L copyright card (2 s), then the title card again (1 s). With Original off
// a tap or a key skips it, which the original does not allow.
import {
  loadCharData, loadDropData, loadGeomData, loadHelpSections, loadItemData, loadMonsterData,
  loadNpcStrings, loadSpellData,
} from '../data.js';
import { loadArt } from '../firstPersonView.js';
import { isOriginal } from '../save.js';
import { session } from '../session.js';
import { renderPhone } from './ui.js';

export const COPYRIGHT = [
  '(c) 2003 Vir2L Studios,',
  'a ZeniMax Media company.',
  'The Elder Scrolls and Vir2L',
  'are registered trademarks',
  'of ZeniMax Media Inc.',
  'All rights reserved.',
];

const LOADING_MS = 4000;
const CARD_MS = 2000;
const LAST_MS = 1000;
const STEP_MS = 100;

const title = (bar) => `
  <img class="og-splash-top" src="assets/img/splashtop.png" alt="The Elder Scrolls Travels">
  <img class="og-splash-bottom" src="assets/img/splashbot.png" alt="Dawnstar">
  ${bar ? '<div class="og-loading" role="progressbar" aria-label="Loading"><i></i></div>' : ''}
`;

const card = () => `
  <img class="og-vir2l" src="assets/img/vir2lLogo.png" alt="Vir2L Studios">
  <p class="og-copyright">${COPYRIGHT.join('<br>')}</p>
  <p class="og-distributed">Distributed by:</p>
  <img class="og-mforma" src="assets/img/mformaLogo.png" alt="Mforma">
`;

const wait = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms); });

// Loads everything while the title card is up, then calls done().
export async function showSplash(done) {
  let finished = false;
  const skippable = !isOriginal();
  const show = (html, variant = '') => {
    const hint = skippable ? '<span class="og-skip">Tap to skip</span>' : '';
    renderPhone('The Elder Scrolls Travels: Dawnstar', `${html}${hint}`, variant);
    session.activeCleanup = stop;
    if (skippable) document.querySelector('.og-phone').addEventListener('click', finish);
  };
  // Only a fresh key press skips, not a modifier or a browser shortcut.
  const onKey = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (!['Enter', ' ', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    finish();
  };
  function stop() {
    finished = true;
    window.removeEventListener('keydown', onKey);
  }
  function finish() {
    if (finished) return;
    stop();
    done();
  }

  const tasks = [
    loadCharData, loadHelpSections, loadMonsterData, loadItemData, loadSpellData,
    loadNpcStrings, loadGeomData, loadDropData, loadArt,
  ];
  let loaded = 0;
  // A file that fails here fails again, and is reported, where it is used.
  const loading = tasks.map((task) => task().catch(() => {}).then(() => { loaded++; }));

  show(title(true));
  if (skippable) window.addEventListener('keydown', onKey);
  for (let elapsed = 0; !finished && (loaded < loading.length || elapsed < LOADING_MS); elapsed += STEP_MS) {
    const bar = document.querySelector('.og-loading i');
    if (bar) bar.style.width = `${100 * Math.min(loaded / loading.length, elapsed / LOADING_MS)}%`;
    await wait(STEP_MS);
  }
  if (finished) return;
  // show() replaces the screen, which would run the cleanup and end the splash.
  session.activeCleanup = null;
  show(card(), 'og-card');
  await wait(CARD_MS);
  if (finished) return;
  session.activeCleanup = null;
  show(title(false));
  await wait(LAST_MS);
  finish();
}
