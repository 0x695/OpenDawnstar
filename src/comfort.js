// Phase 2 comfort settings: volume, game speed and pause. The Settings entries
// for volume and speed show only with Original off (Original means the game as
// in 2003: silent, 1x speed, no pause). Pause is the P key during a dungeon;
// any key, or a click on the overlay, resumes.

import { registerSettingsEntries, setSetting } from './settings.js';
import { isOriginal } from './save.js';
import { nextVolume, volumePercent } from './audio.js';
import {
  clockCount, gameSpeed, isClockPaused, nextSpeed, setClockPaused,
} from './realtime.js';
import { isTouchUi } from './platform.js';

// What a keypress does to the clock: 'pause', 'resume', or null (not ours).
// Modifier chords are left alone, except that a paused game resumes on a plain key.
export function pauseKeyAction({
  key, ctrl = false, meta = false, alt = false, repeat = false,
  original = false, paused = false, clockRunning = false,
}) {
  const chord = ctrl || meta || alt;
  if (paused) return chord || repeat ? null : 'resume'; // a held key must not resume at once
  if (original || repeat || chord || !clockRunning) return null;
  return String(key).toLowerCase() === 'p' ? 'pause' : null;
}

let overlay = null;

function showOverlay(on) {
  if (on && !overlay) {
    overlay = document.createElement('div');
    overlay.id = 'pause-overlay';
    overlay.setAttribute('role', 'status');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;'
      + 'align-items:center;justify-content:center;background:rgba(0,0,0,0.6);color:#e8dcb0;'
      + 'font-family:inherit;font-size:28px;cursor:pointer;user-select:none;';
    overlay.innerHTML = '<p style="margin:0">Paused</p>'
      + '<p style="margin:8px 0 0;font-size:14px">' + (isTouchUi() ? 'Tap' : 'Press any key') + ' to resume</p>';
    overlay.addEventListener('click', () => resume());
    document.body.appendChild(overlay);
  } else if (!on && overlay) {
    overlay.remove();
    overlay = null;
  }
}

function pause() {
  setClockPaused(true);
  showOverlay(isClockPaused());
}

function resume() {
  setClockPaused(false);
  showOverlay(false);
}

// Capture phase, so a key that resumes does not also act in the view below.
window.addEventListener('keydown', (e) => {
  const action = pauseKeyAction({
    key: e.key,
    ctrl: e.ctrlKey,
    meta: e.metaKey,
    alt: e.altKey,
    repeat: e.repeat,
    original: isOriginal(),
    paused: isClockPaused(),
    clockRunning: clockCount() > 0,
  });
  if (!action) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (action === 'pause') pause();
  else resume();
}, true);

// The touch layouts have a Pause button (data-pause); Original has none.
document.addEventListener?.('click', (e) => {
  if (e.target?.closest?.('[data-pause]') && !isOriginal() && clockCount() > 0) pause();
});

registerSettingsEntries(({ refresh }) => {
  if (isOriginal()) return [];
  const volume = volumePercent();
  const speed = gameSpeed();
  return [
    {
      id: 'volume',
      label: `Volume: ${volume}%`,
      onSelect: () => {
        setSetting('volume', nextVolume(volume));
        refresh('volume');
      },
    },
    {
      id: 'speed',
      label: `Game speed: ${speed}x`,
      onSelect: () => {
        setSetting('speed', nextSpeed(speed));
        refresh('speed');
      },
    },
  ];
});
