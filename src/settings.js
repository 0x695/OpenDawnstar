// Settings added by this port (Phase 2), kept in one JSON value so a feature
// does not need its own storage key or a save migration. Nothing here changes
// the game while the Original switch is on; features check isOriginal()
// themselves where they would alter play.

const KEY = 'dawnstar_settings';
const listeners = new Set();

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}

export function getSetting(name, fallback) {
  const all = read();
  return name in all ? all[name] : fallback;
}

export function setSetting(name, value) {
  const all = read();
  all[name] = value;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage full or blocked */ }
  for (const fn of listeners) fn(name, value);
}

// fn(name, value) runs after a setting changes. Returns the unsubscribe function.
export function onSettingChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Screens that hang off the Settings screen register themselves here, at import
// time. build({ refresh, back }) returns [{ id, label, onSelect }]; refresh(id)
// redraws Settings with that entry highlighted. Entries show only with Original off.
const providers = [];
export function registerSettingsEntries(build) {
  providers.push(build);
}
export function settingsEntries(ctx) {
  return providers.flatMap((build) => build(ctx));
}
