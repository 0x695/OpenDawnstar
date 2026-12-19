// The browser clock behind sim/step.js: one tick every TICK_MS (250 ms) while a
// dungeon view is up, or faster or slower with the game speed setting. The sim
// tick itself is always TICK_MS; only how often it is called changes. A hidden
// tab gets no ticks at all, and a paused clock gets none until resumed.

import { TICK_MS } from './sim/step.js';
import { getSetting } from './settings.js';
import { isOriginal } from './save.js';

export const SPEEDS = [0.5, 1, 1.5, 2];

// The speed the player picked, or 1 when the stored value is not one of SPEEDS.
export function gameSpeed() {
  const value = Number(getSetting('speed', 1));
  return SPEEDS.includes(value) ? value : 1;
}

// The next speed after current, wrapping back to the slowest.
export function nextSpeed(current) {
  const i = SPEEDS.indexOf(Number(current));
  if (i < 0) return 1;
  return SPEEDS[(i + 1) % SPEEDS.length];
}

// Milliseconds between ticks. Original plays at 1x whatever the setting says.
export function clockIntervalMs(speed, original) {
  if (original || !SPEEDS.includes(speed)) return TICK_MS;
  return Math.round(TICK_MS / speed);
}

// Every running clock, so a pause can stop and restart them all.
const clocks = new Set();
let paused = false;

export function clockCount() {
  return clocks.size;
}
export function isClockPaused() {
  return paused;
}
// Stops or restarts every running clock. Pausing with no clock running does nothing.
export function setClockPaused(value) {
  paused = Boolean(value) && clocks.size > 0;
  for (const clock of clocks) clock.restart();
  return paused;
}

// Calls tick(TICK_MS) until the returned function is called.
export function startClock(tick) {
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; };
  const run = () => {
    stop();
    if (document.hidden || paused) return;
    timer = setInterval(() => tick(TICK_MS), clockIntervalMs(gameSpeed(), isOriginal()));
  };
  const onVisibility = () => (document.hidden ? stop() : run());
  const clock = { restart: run };
  clocks.add(clock);
  document.addEventListener('visibilitychange', onVisibility);
  run();
  return () => {
    stop();
    clocks.delete(clock);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
