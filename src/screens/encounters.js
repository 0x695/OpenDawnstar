// Death and the two endings. Fighting and chests happen in the dungeon view
// itself (sim/step.js).
import { sfx } from '../audio.js';
import { loadNpcStrings } from '../data.js';
import { session } from '../session.js';
import { startClock } from '../realtime.js';
import { ensureQuest, mountDungeon, persistProgress, resetRun, rollDie } from '../play.js';
import { endScreen } from '../sim/quest.js';
import { waitDead } from '../sim/step.js';
import { showExiting, showMainMenu } from './menus.js';
import { escapeHtml, renderPhone, showPopup } from './ui.js';

// death: what onDeath() of sim/quest.js returned. A black screen for a few
// seconds, during which the siege goes on, then back to the game.
export function showDeath({ title, durationMs }) {
  renderPhone(title, `<p class="og-big" role="alert">${escapeHtml(title)}</p>`, 'og-black');
  const { sim, quest } = session;
  let left = durationMs;
  session.activeCleanup = startClock((elapsedMs) => {
    const second = quest.ambush?.seconds;
    const events = waitDead(sim, elapsedMs, rollDie);
    if (events.length || quest.ambush?.seconds !== second) persistProgress();
    left -= elapsedMs;
    if (quest.ended) showEnding();
    else if (left <= 0) mountDungeon();
  });
}

// The last screen of a finished game, the copyright farewell, then the main
// menu (the original closes there).
export async function showEnding() {
  const quest = ensureQuest();
  const strings = await loadNpcStrings();
  const { title, text } = endScreen(quest, strings);
  if (quest.ended === 'victory') sfx.victory();
  else sfx.defeat();
  showPopup(title, text, () => showExiting(() => {
    resetRun();
    showMainMenu();
  }));
}
