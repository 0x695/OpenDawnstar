// The dungeon's on-screen pad under a finger: a press acts at once, and holding
// a movement button repeats it. Repeats are asked for on the game tick (the
// view's tick()), so they never go faster than the rules, which take one
// request a tick. The mouse and the keyboard keep their plain clicks.
import { buzz } from './haptics.js';

export const HOLD_DELAY_MS = 350;
// A turn repeats every second tick: every tick spins too fast to stop.
export const TURN_TICKS = 2;

const isTurn = (move) => move === 'turnLeft' || move === 'turnRight';

// press(id, move) / release(id) / clear(); due(tickMs) is the move to ask for on
// this tick, or null. The last button pressed wins.
export function createRepeater({ now = () => performance.now(), delayMs = HOLD_DELAY_MS } = {}) {
  let held = [];
  return {
    press(id, move) {
      const t = now();
      held = [...held.filter((h) => h.id !== id), { id, move, since: t, last: t }];
    },
    release(id) { held = held.filter((h) => h.id !== id); },
    clear() { held = []; },
    due(tickMs) {
      const top = held.at(-1);
      if (!top) return null;
      const t = now();
      if (t - top.since < delayMs) return null;
      // Half a tick of slack for timer jitter.
      if (isTurn(top.move) && t - top.last < tickMs * (TURN_TICKS - 0.5)) return null;
      top.last = t;
      return top.move;
    },
  };
}

const SLACK_PX = 16;

function outside(button, event) {
  const box = button.getBoundingClientRect?.();
  if (!box) return false;
  return event.clientX < box.left - SLACK_PX || event.clientX > box.right + SLACK_PX
    || event.clientY < box.top - SLACK_PX || event.clientY > box.bottom + SLACK_PX;
}

// Fingers act on pointerdown (so a second thumb works while one is holding) and
// the click that follows is dropped. move: what holding repeats, if anything.
export function bindPadButton(button, handler, { repeater = null, move = null } = {}) {
  let pointer = null;
  let swallow = false;
  const release = (event) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    button.classList?.remove('held');
    repeater?.release(button.id);
  };
  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') { swallow = false; return; }
    pointer = event.pointerId;
    swallow = true;
    button.classList?.add('held');
    buzz();
    handler();
    if (move !== null) repeater?.press(button.id, move);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
    button.addEventListener(type, release);
  }
  button.addEventListener('pointermove', (event) => {
    if (event.pointerId === pointer && outside(button, event)) release(event);
  });
  button.addEventListener('click', (event) => {
    // detail 0 is Enter or Space on a focused button, never a finger.
    if (swallow && event.detail !== 0) { swallow = false; return; }
    handler();
  });
}

// Drops whatever is held when the page loses the player. Returns the unbinder.
export function clearOnLeave(repeater) {
  const clear = () => repeater.clear();
  const onHidden = () => { if (document.hidden) repeater.clear(); };
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    repeater.clear();
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', onHidden);
  };
}
