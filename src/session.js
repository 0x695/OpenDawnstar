export const app = document.getElementById('app');

// Everything the screens share while a game is running.
export const session = {
  selectedClassIndex: 0,
  player: null, // the character: the record of docs/spec/state.md, saved as is
  world: null, // every level and what has changed in it (sim/world.js)
  sim: null, // the real-time state around the world (sim/step.js)
  pos: null, // { level, x, y, facing }
  quest: null, // champions, clues, siege and ending (sim/quest.js), saved as is
  viewMode: 'fp', // 'fp' = first-person (default), 'map' = top-down fallback
  activeCleanup: null, // unmounts the current view
  screenSerial: 0, // bumped per screen change, so a slow load can tell
};

export function render(html) {
  if (session.activeCleanup) { session.activeCleanup(); session.activeCleanup = null; }
  session.screenSerial++;
  app.innerHTML = `<div class="screen">${html}</div>`;
}
