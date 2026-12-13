import { saveQuestState, loadQuestState } from './save.js';
import { newQuestState } from './quest.js';

export const app = document.getElementById('app');

// Everything the screens share while a game is running.
export const session = {
  selectedClassIndex: 0,
  livePlayer: null, // the character in play: vitals, level, skills, spells
  world: null, // every level and what has changed in it (sim/world.js)
  pos: null, // { level, x, y, facing }
  mark: null, // where the last camp portal was entered
  viewMode: 'fp', // 'fp' = first-person (default), 'map' = top-down fallback
  questState: null,
  activeCleanup: null, // unmounts the current view
};

export function render(html) {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  app.innerHTML = `<div class="screen">${html}</div>`;
}

export function ensureQuestState() {
  if (!session.questState) session.questState = loadQuestState() || newQuestState();
  return session.questState;
}

export function persistQuestState() {
  if (session.questState) saveQuestState(session.questState);
}
