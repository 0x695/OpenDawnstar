// Keyboard and touch input shared by the two dungeon views. Presses become
// requests for the next tick (see sim/step.js). Keys do not auto-repeat.
import { isOriginal } from './save.js';
import { getSetting } from './settings.js';

// Every rebindable action with the keys the original (and the defaults) use.
// Keys are KeyboardEvent.key, lower-cased. In the top-down view forward, right,
// back and left mean north, east, south and west.
export const ACTIONS = [
  { id: 'forward', label: 'Forward', keys: ['arrowup', 'w', '2'] },
  { id: 'back', label: 'Back', keys: ['arrowdown', 's', '8'] },
  { id: 'left', label: 'Turn left', keys: ['arrowleft', 'a'] },
  { id: 'right', label: 'Turn right', keys: ['arrowright', 'd'] },
  { id: 'strafeLeft', label: 'Strafe left', keys: ['q', '4'] },
  { id: 'strafeRight', label: 'Strafe right', keys: ['e', '6'] },
  { id: 'act', label: 'Act / use', keys: [' ', 'enter'] },
  { id: 'attack', label: 'Attack', keys: ['1'] },
  { id: 'interact', label: 'Interact', keys: ['9'] },
  { id: 'cast', label: 'Cast spell', keys: ['3', 'f'] },
  { id: 'cycle', label: 'Next spell', keys: ['5', 'r'] },
  { id: 'camp', label: 'Camp', keys: ['0', 'c'] },
  { id: 'map', label: 'Minimap size', keys: ['*', 'm'] },
  { id: 'options', label: 'Options', keys: ['7', 'o', 'escape'] },
];

const SETTING = 'keybindings';

export function defaultBindings() {
  return Object.fromEntries(ACTIONS.map(({ id, keys }) => [id, [...keys]]));
}

// Stored bindings laid over the defaults. Anything malformed, or any key two
// actions claim, falls back to the default for that action. With Original on
// the defaults always apply.
export function resolveBindings(stored) {
  const result = defaultBindings();
  if (!stored || typeof stored !== 'object') return result;
  const used = new Set();
  const custom = [];
  for (const { id } of ACTIONS) {
    const keys = stored[id];
    if (!Array.isArray(keys) || !keys.length || !keys.every((k) => typeof k === 'string' && k)) continue;
    const clean = [...new Set(keys.map((k) => k.toLowerCase()))];
    if (clean.some((k) => used.has(k))) continue;
    clean.forEach((k) => used.add(k));
    custom.push([id, clean]);
  }
  // A default key another action has taken over is not kept by its old action.
  for (const [id, keys] of custom) result[id] = keys;
  const customIds = new Set(custom.map(([id]) => id));
  for (const { id, keys } of ACTIONS) {
    if (customIds.has(id)) continue;
    result[id] = keys.filter((k) => !used.has(k));
    if (!result[id].length) result[id] = [...keys];
  }
  return result;
}

export function getBindings() {
  return isOriginal() ? defaultBindings() : resolveBindings(getSetting(SETTING, null));
}
export const BINDINGS_SETTING = SETTING;

// Which action holds this key, or null.
export function actionForKey(bindings, key) {
  const k = String(key).toLowerCase();
  return ACTIONS.find(({ id }) => bindings[id].includes(k))?.id ?? null;
}

// Binds one key to an action, replacing that action's keys. Refuses a key that
// belongs to another action: { ok: false, conflict: action id }.
// Keys other features listen for on their own (pause, full map, journal).
export const RESERVED_KEYS = { p: 'Pause', n: 'Map screen', j: 'Journal' };

export function bindKey(bindings, action, key) {
  const k = String(key).toLowerCase();
  if (RESERVED_KEYS[k]) return { ok: false, conflict: 'reserved', reservedFor: RESERVED_KEYS[k] };
  const owner = actionForKey(bindings, k);
  if (owner && owner !== action) return { ok: false, conflict: owner };
  return { ok: true, bindings: { ...bindings, [action]: [k] } };
}

export function keyName(key) {
  if (key === ' ') return 'Space';
  if (key.startsWith('arrow')) return { up: 'Up', down: 'Down', left: 'Left', right: 'Right' }[key.slice(5)];
  return key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
}

// handlers: { action id: function }. Returns { key: function } for bindControls.
export function keyMap(handlers, bindings = getBindings()) {
  const map = {};
  for (const { id } of ACTIONS) {
    if (handlers[id]) for (const key of bindings[id]) map[key] = handlers[id];
  }
  return map;
}

// The handlers for the actions both views share.
export function actionHandlers({ request, onOptions }) {
  return {
    act: () => request({ act: true }),
    attack: () => request({ attack: true }),
    interact: () => request({ interact: true }),
    cast: () => request({ cast: true }),
    cycle: () => request({ cycle: true }),
    camp: () => request({ camp: true }),
    options: () => onOptions && onOptions(),
  };
}

// keys: { lower-case key: handler }; buttons: { element id: handler }. Buttons
// that are not on the page are skipped.
// Returns the function that stops listening to the keyboard.
export function bindControls(container, keys, buttons) {
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const handler = keys[String(e.key).toLowerCase()];
    if (!handler) return;
    e.preventDefault();
    if (!e.repeat) handler();
  };
  window.addEventListener('keydown', onKey);
  for (const [id, handler] of Object.entries(buttons)) {
    const el = container.querySelector('#' + id);
    if (el) el.addEventListener('click', handler);
  }
  return () => window.removeEventListener('keydown', onKey);
}

// What a finger did: 'up', 'down', 'left', 'right', 'tap' or null (a long press
// or a drag that went nowhere clear).
export function classifySwipe(dx, dy, ms, { minDist = 28, maxTap = 10, maxTapMs = 450 } = {}) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < maxTap && ay < maxTap) return ms <= maxTapMs ? 'tap' : null;
  if (Math.max(ax, ay) < minDist) return null;
  if (ax > ay * 1.2) return dx > 0 ? 'right' : 'left';
  if (ay > ax * 1.2) return dy > 0 ? 'down' : 'up';
  return null;
}

// Swipes and taps on the view. handlers: { up, down, left, right, tap }. Touch
// and pen only, so the mouse keeps clicking the icons. Always on, whatever the
// Original setting says. Returns the function that stops listening.
export function bindSwipe(el, handlers) {
  let start = null;
  const down = (e) => {
    if (e.pointerType === 'mouse') return;
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const up = (e) => {
    if (!start || start.id !== e.pointerId) return;
    const gesture = classifySwipe(e.clientX - start.x, e.clientY - start.y, e.timeStamp - start.t);
    start = null;
    if (gesture && handlers[gesture]) handlers[gesture]();
  };
  const cancel = () => { start = null; };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
  };
}
