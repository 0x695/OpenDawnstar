// Death and the two endings. Fighting and chests happen in the dungeon view
// itself (sim/step.js).
import { sfx } from '../audio.js';
import { loadNpcStrings } from '../data.js';
import { render, session } from '../session.js';
import { startClock } from '../realtime.js';
import { ensureQuest, mountDungeon, persistProgress, resetRun, rollDie } from '../play.js';
import { endScreen } from '../sim/quest.js';
import { waitDead } from '../sim/step.js';
import { showMainMenu } from './menus.js';
import { escapeHtml, showPopup } from './ui.js';

// death: what onDeath() of sim/quest.js returned. A black screen for a few
// seconds, during which the siege goes on, then back to the game.
export async function showDeath({ title, durationMs }) {
  const strings = await loadNpcStrings();
  render(`
    <div class="death-screen" role="alert">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(strings[4][13])}</p>
    </div>
  `);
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

// The last screen of a finished game, then the main menu.
export async function showEnding() {
  const quest = ensureQuest();
  const strings = await loadNpcStrings();
  const { title, text } = endScreen(quest, strings);
  if (quest.ended === 'victory') sfx.victory();
  else sfx.defeat();
  showPopup(title, text, () => {
    resetRun();
    showMainMenu();
  });
}
