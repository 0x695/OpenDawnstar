// The browser clock behind sim/step.js: one tick every 250 ms while a dungeon
// view is up. A hidden tab gets no ticks at all.

import { TICK_MS } from './sim/step.js';

// Calls tick(TICK_MS) until the returned function is called.
export function startClock(tick) {
  let timer = null;
  const pause = () => { clearInterval(timer); timer = null; };
  const run = () => {
    pause();
    if (!document.hidden) timer = setInterval(() => tick(TICK_MS), TICK_MS);
  };
  const onVisibility = () => (document.hidden ? pause() : run());
  document.addEventListener('visibilitychange', onVisibility);
  run();
  return () => {
    pause();
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
