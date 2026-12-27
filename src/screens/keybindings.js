// Settings > Controls: pick an action, press a key. Only offered with Original
// off (Settings lists its entries only then), and the bindings are ignored
// while it is on (see getBindings).
import {
  ACTIONS, BINDINGS_SETTING, bindKey, defaultBindings, getBindings, keyName,
} from '../controls.js';
import { setSetting, registerSettingsEntries } from '../settings.js';
import { session } from '../session.js';
import { showMenu } from './ui.js';
import { isTouchOnly } from '../platform.js';

function showBindings(selected = null, note = '') {
  const bindings = getBindings();
  const entries = ACTIONS.map(({ id, label }) => ({
    id,
    label: `${label}: ${bindings[id].map(keyName).join(' ')}`,
    onSelect: () => capture(id),
  }));
  entries.push({
    id: 'reset',
    label: 'Reset to defaults',
    onSelect: () => {
      setSetting(BINDINGS_SETTING, defaultBindings());
      showBindings('reset', 'Keys reset.');
    },
  });
  showMenu({
    title: 'Controls',
    prompt: note || 'Choose an action, then press the key to use for it.',
    entries,
    selected: Math.max(0, entries.findIndex(({ id }) => id === selected)),
    back: () => settingsBack(),
    backLabel: 'Back',
  });
}

// Releasing Space would otherwise click the entry that has focus on the next screen.
function swallowKeyUp() {
  const stop = (e) => { e.preventDefault(); window.removeEventListener('keyup', stop, true); };
  window.addEventListener('keyup', stop, true);
}

let settingsBack = () => {};

function capture(action) {
  const { label } = ACTIONS.find(({ id }) => id === action);
  showMenu({
    title: label,
    prompt: 'Press a key. Escape or Cancel keeps the current one.',
    back: () => showBindings(action),
  });
  // showMenu's own handler (added first) turns Escape and Backspace into Cancel.
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const key = String(e.key).toLowerCase();
    if (key === 'escape' || key === 'backspace' || key === 'shift' || key === 'control'
      || key === 'alt' || key === 'meta' || key === 'dead' || key === 'unidentified') return;
    e.preventDefault();
    const result = bindKey(getBindings(), action, key);
    if (!result.ok) {
      swallowKeyUp();
      const other = ACTIONS.find(({ id }) => id === result.conflict)?.label ?? result.reservedFor;
      showBindings(action, `${keyName(key)} is already used for ${other}.`);
      return;
    }
    setSetting(BINDINGS_SETTING, result.bindings);
    swallowKeyUp();
    showBindings(action, `${label}: ${keyName(key)}`);
  };
  window.addEventListener('keydown', onKey);
  const previous = session.activeCleanup;
  session.activeCleanup = () => {
    window.removeEventListener('keydown', onKey);
    previous?.();
  };
}

// Binding takes a key press, so a phone without a keyboard is not offered it.
registerSettingsEntries(({ refresh, back }) => (isTouchOnly() ? [] : [{
  id: 'controls',
  label: 'Controls',
  onSelect: () => {
    settingsBack = back('controls');
    showBindings();
  },
}]));
