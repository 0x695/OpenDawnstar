import { saveQuestState, loadQuestState } from './save.js';
import { newQuestState } from './quest.js';

export const app = document.getElementById('app');

// Everything the screens share while a game is running.
export const session = {
  selectedClassIndex: 0,
  livePlayer: null, // the character in play: vitals, level, skills, spells
  world: null, // every level and what has changed in it (sim/world.js)
  sim: null, // the real-time state around the world (sim/step.js)
  pos: null, // { level, x, y, facing }
  mark: null, // where the last camp portal was entered
  ambush: null, // the attack waves after the accusation, while they run
  viewMode: 'fp', // 'fp' = first-person (default), 'map' = top-down fallback
  questState: null,
  activeCleanup: null, // unmounts the current view
  screenSerial: 0, // bumped per screen change, so a slow load can tell
};

export function render(html) {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  session.screenSerial++;
  app.innerHTML = `<div class="screen">${html}</div>`;
}

export function ensureQuestState() {
  if (!session.questState) session.questState = loadQuestState() || newQuestState();
  return session.questState;
}

export function persistQuestState() {
  if (session.questState) saveQuestState(session.questState);
}
