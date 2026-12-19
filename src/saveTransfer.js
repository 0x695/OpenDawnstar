// Export and import of everything this game keeps in localStorage, as one JSON
// file. No DOM here, so it can be tested; src/saves.js has the screens.
//
// Only keys on the allowlist below are ever read or written. An imported file
// naming any other key is rejected whole.

import { SAVE_SLOTS, SAVE_VERSION, migrateSaves } from './save.js';

const PREFIX = 'dawnstar_';
export const FORMAT = 'dawnstar-save';
const MAX_VALUE_LENGTH = 2_000_000;

// Names without the prefix. Features that keep their own key add it with
// allowExportKey() at import time.
const ALLOWED = new Set([
  'version', 'character', 'progress', 'quest', 'slot', 'settings',
  'original', 'difficulty', 'muted', 'radar_size_idx',
]);
for (let n = 2; n <= SAVE_SLOTS; n++) ALLOWED.add(`slot${n}`);

export function allowExportKey(name) {
  if (/^[a-z0-9_]{1,40}$/.test(name)) ALLOWED.add(name);
}

export const exportKeys = () => [...ALLOWED];

// Entries that hold a JSON value, as opposed to a flag or a number.
const JSON_KEYS = (name) => !['version', 'original', 'difficulty', 'muted', 'radar_size_idx'].includes(name);

// FNV-1a over the data in a fixed key order. It catches a damaged or hand
// edited file; it is not protection against someone who wants to cheat.
export function checksum(data) {
  const text = JSON.stringify(Object.keys(data).sort().map((k) => [k, data[k]]));
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function hasCharacter(json) {
  try { return isPlain(JSON.parse(json)?.character); } catch { return false; }
}

export function buildExport(now = new Date()) {
  const data = {};
  for (const name of [...ALLOWED].sort()) {
    const value = localStorage.getItem(PREFIX + name);
    if (value === null) continue;
    if (/^slot\d*$/.test(name) && !hasCharacter(value)) continue; // import would reject it
    data[name] = value;
  }
  // A game with no version stored has not been migrated: say which it is.
  const version = Number(data.version) || 0;
  return { format: FORMAT, version, date: now.toISOString(), checksum: checksum(data), data };
}

export function exportFileName(now = new Date()) {
  const d = now.toISOString().slice(0, 10);
  return `opendawnstar-saves-${d}.json`;
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Reads and checks a file's text. Returns { ok: true, bundle } or
// { ok: false, error }. Nothing is stored here.
export function parseImport(text) {
  const fail = (error) => ({ ok: false, error });
  let bundle;
  try {
    bundle = JSON.parse(text);
  } catch {
    return fail('This is not a save file.');
  }
  if (!isPlain(bundle) || bundle.format !== FORMAT) return fail('This is not an OpenDawnstar save file.');
  if (!Number.isInteger(bundle.version) || bundle.version < 0) return fail('The save file has no valid version.');
  if (bundle.version > SAVE_VERSION) return fail('This save is from a newer version of the game.');
  if (!isPlain(bundle.data)) return fail('The save file has no data.');
  const names = Object.keys(bundle.data);
  if (!names.length) return fail('The save file is empty.');
  for (const name of names) {
    if (!ALLOWED.has(name)) return fail(`The save file holds an unknown entry (${name.slice(0, 20)}).`);
    const value = bundle.data[name];
    if (typeof value !== 'string' || value.length > MAX_VALUE_LENGTH) return fail(`Entry ${name} is not valid.`);
    if (JSON_KEYS(name)) {
      let parsed;
      try { parsed = JSON.parse(value); } catch { return fail(`Entry ${name} is damaged.`); }
      if (!isPlain(parsed)) return fail(`Entry ${name} is not valid.`);
    }
  }
  if (bundle.checksum !== checksum(bundle.data)) return fail('The save file is damaged (checksum differs).');
  // The stored version has to agree with the one the file claims.
  if ('version' in bundle.data && Number(bundle.data.version) !== bundle.version) return fail('The save file is inconsistent.');
  // A slot or the autosave must at least hold a character.
  for (const name of names) {
    if (name === 'character' && !JSON.parse(bundle.data.character).name) return fail('The saved character has no name.');
    if (/^slot\d*$/.test(name)) {
      const slot = JSON.parse(bundle.data[name]);
      if (!isPlain(slot.character)) return fail(`Entry ${name} holds no character.`);
    }
  }
  return { ok: true, bundle };
}

// What the player is asked to confirm: the characters in a file.
export function describeImport(bundle) {
  const lines = [];
  for (const name of Object.keys(bundle.data).sort()) {
    if (name === 'character') {
      lines.push(`Current game: ${JSON.parse(bundle.data.character).name}`);
    } else if (/^slot\d*$/.test(name)) {
      const n = name === 'slot' ? 1 : Number(name.slice(4));
      lines.push(`Slot ${n}: ${JSON.parse(bundle.data[name]).character.name}`);
    }
  }
  return lines;
}

// Replaces every allowlisted entry with the file's and upgrades what came from
// an older version. data: what migrateSaves needs ({ classStats }). On any
// failure the previous entries are put back.
export function applyImport(bundle, data) {
  const before = {};
  for (const name of ALLOWED) {
    const v = localStorage.getItem(PREFIX + name);
    if (v !== null) before[name] = v;
  }
  const restore = () => {
    for (const name of ALLOWED) localStorage.removeItem(PREFIX + name);
    for (const [name, v] of Object.entries(before)) localStorage.setItem(PREFIX + name, v);
  };
  try {
    for (const name of ALLOWED) localStorage.removeItem(PREFIX + name);
    for (const [name, v] of Object.entries(bundle.data)) localStorage.setItem(PREFIX + name, v);
    // A file from before versioning holds no version entry: that means 0.
    if (!('version' in bundle.data) && bundle.version > 0) localStorage.setItem(PREFIX + 'version', String(bundle.version));
    migrateSaves(data);
    return { ok: true };
  } catch (e) {
    restore();
    return { ok: false, error: 'The save file could not be used.' };
  }
}
