// A short buzz on button presses, for fingers only. A device comfort setting
// like swiping, so it works whatever the Original setting says.
import { getSetting, setSetting } from './settings.js';
import { isTouchUi } from './platform.js';

export const HAPTIC_MS = 12;
const KEY = 'haptics';

export const hapticsOn = () => getSetting(KEY, true) !== false;
export const setHaptics = (on) => setSetting(KEY, Boolean(on));
export const hapticsAvailable = () => isTouchUi() && typeof globalThis.navigator?.vibrate === 'function';

export function buzz(ms = HAPTIC_MS) {
  if (!hapticsOn()) return;
  try { globalThis.navigator?.vibrate?.(ms); } catch { /* not allowed here */ }
}

if (globalThis.window && globalThis.document) {
  // On click, so that scrolling a list does not buzz. The dungeon pad acts on
  // pointerdown and buzzes itself (hold.js).
  document.addEventListener('click', (event) => {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    const button = event.target?.closest?.('button');
    if (button && !button.classList.contains('touch-btn')) buzz();
  }, true);
}
