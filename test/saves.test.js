import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installLocalStorage, readData } from './helpers.js';
import * as save from '../src/save.js';
import {
  allowExportKey, applyImport, buildExport, checksum, describeImport, exportKeys, parseImport,
} from '../src/saveTransfer.js';

const { classStats } = readData('charin.json');
const data = { classStats };

let store;
beforeEach(() => { store = installLocalStorage(); });

function play(name, level = 3) {
  save.saveCharacter({ name, level, classIndex: 1, gold: 5 });
  save.saveProgress({ level, pos: null, levels: {} });
  save.saveQuestState({ traitorIndex: 2 });
}

test('slot 1 is still the key `slot`, and the others have their own', () => {
  play('Ann');
  save.writeSaveSlot();
  assert.ok(store.has('dawnstar_slot'));
  play('Bea');
  save.writeSaveSlot(3);
  assert.ok(store.has('dawnstar_slot3'));
  assert.equal(save.loadSaveSlot().character.name, 'Ann');
  assert.equal(save.loadSaveSlot(1).character.name, 'Ann');
  assert.equal(save.loadSaveSlot(3).character.name, 'Bea');
  assert.equal(save.loadSaveSlot(2), null);
  assert.equal(typeof save.loadSaveSlot(3).savedAt, 'number');
});

test('slots outside 1..5 are ignored', () => {
  play('Ann');
  save.writeSaveSlot(6);
  save.writeSaveSlot(0);
  save.writeSaveSlot(1.5);
  assert.equal([...store.keys()].filter((k) => k.startsWith('dawnstar_slot')).length, 0);
  assert.equal(save.loadSaveSlot(9), null);
  assert.equal(save.restoreSaveSlot(9), false);
});

test('restoring a slot puts that game in place of the autosave', () => {
  play('Ann', 2);
  save.writeSaveSlot(2);
  play('Bea', 7);
  assert.ok(save.restoreSaveSlot(2));
  assert.equal(save.loadCharacter().name, 'Ann');
  assert.equal(save.loadProgress().level, 2);
  assert.equal(save.restoreSaveSlot(4), false);
  assert.equal(save.loadCharacter().name, 'Ann');
});

test('a manual save written before slots existed still loads', () => {
  store.set('dawnstar_slot', JSON.stringify({ character: { name: 'Old' }, progress: null, quest: null }));
  assert.equal(save.loadSaveSlot().character.name, 'Old');
  assert.ok(save.restoreSaveSlot());
  assert.equal(save.loadCharacter().name, 'Old');
});

test('export holds only allowed keys, with version, date and checksum', () => {
  play('Ann');
  save.writeSaveSlot(2);
  store.set('dawnstar_version', String(save.SAVE_VERSION));
  store.set('dawnstar_other', '{}');
  store.set('unrelated', 'x');
  const out = buildExport(new Date('2026-12-19T10:00:00Z'));
  assert.equal(out.version, save.SAVE_VERSION);
  assert.equal(out.date, '2026-12-19T10:00:00.000Z');
  assert.equal(out.checksum, checksum(out.data));
  assert.deepEqual(Object.keys(out.data).sort(), ['character', 'progress', 'quest', 'slot2', 'version']);
});

function exported() {
  play('Ann');
  save.writeSaveSlot(1);
  play('Bea');
  save.writeSaveSlot(4);
  store.set('dawnstar_version', String(save.SAVE_VERSION));
  return JSON.stringify(buildExport());
}

test('export then import into an empty store restores everything', () => {
  const text = exported();
  store.clear();
  const parsed = parseImport(text);
  assert.ok(parsed.ok, parsed.error);
  assert.deepEqual(describeImport(parsed.bundle), ['Current game: Bea', 'Slot 1: Ann', 'Slot 4: Bea']);
  assert.ok(applyImport(parsed.bundle, data).ok);
  assert.equal(save.loadCharacter().name, 'Bea');
  assert.equal(save.loadSaveSlot(1).character.name, 'Ann');
  assert.equal(save.loadSaveSlot(4).character.name, 'Bea');
});

test('import replaces what was there, leaving other keys alone', () => {
  const text = exported();
  store.clear();
  play('Zed');
  save.writeSaveSlot(5);
  store.set('dawnstar_version', String(save.SAVE_VERSION));
  store.set('dawnstar_foreign', 'keep');
  assert.ok(applyImport(parseImport(text).bundle, data).ok);
  assert.equal(save.loadSaveSlot(5), null);
  assert.equal(store.get('dawnstar_foreign'), 'keep');
});

test('import rejects junk, other formats, newer versions and tampering', () => {
  const good = JSON.parse(exported());
  const bad = (mutate) => {
    const copy = structuredClone(good);
    mutate(copy);
    return parseImport(JSON.stringify(copy));
  };
  assert.equal(parseImport('not json').ok, false);
  assert.equal(parseImport('[]').ok, false);
  assert.equal(bad((b) => { b.format = 'x'; }).ok, false);
  assert.equal(bad((b) => { b.version = save.SAVE_VERSION + 1; }).ok, false);
  assert.equal(bad((b) => { b.version = 'four'; }).ok, false);
  assert.equal(bad((b) => { b.checksum = '00000000'; }).ok, false);
  assert.equal(bad((b) => { b.data.character = b.data.character.replace('Bea', 'Cheat'); }).ok, false);
  assert.equal(bad((b) => { b.data = {}; }).ok, false);
});

test('import rejects keys that are not on the allowlist, even with a valid checksum', () => {
  const good = JSON.parse(exported());
  for (const name of ['evil', '__proto__', 'slot6', '../x', 'dawnstar_character']) {
    const copy = structuredClone(good);
    Object.defineProperty(copy.data, name, { value: '{}', enumerable: true, configurable: true, writable: true });
    copy.checksum = checksum(copy.data);
    const result = parseImport(JSON.stringify(copy));
    assert.equal(result.ok, false, name);
  }
  // Values must be strings holding the right kind of JSON.
  const copy = structuredClone(good);
  copy.data.character = { name: 'x' };
  copy.checksum = checksum(copy.data);
  assert.equal(parseImport(JSON.stringify(copy)).ok, false);
  copy.data.character = '[1]';
  copy.checksum = checksum(copy.data);
  assert.equal(parseImport(JSON.stringify(copy)).ok, false);
});

test('a version 3 file is migrated on import', () => {
  // A save from version 3: one player record, no new quest yet.
  const character = JSON.stringify({ name: 'Old', skillPairs: [], level: 2 });
  const dataIn = { version: '3', character, progress: JSON.stringify({ level: 2, levels: {} }) };
  const bundle = { format: 'dawnstar-save', version: 3, date: 'x', checksum: checksum(dataIn), data: dataIn };
  const parsed = parseImport(JSON.stringify(bundle));
  assert.ok(parsed.ok, parsed.error);
  assert.ok(applyImport(parsed.bundle, { ...data, roll: () => 1 }).ok);
  assert.equal(store.get('dawnstar_version'), String(save.SAVE_VERSION));
  assert.ok(save.loadQuestState());
});

test('a failed import puts the previous saves back', () => {
  play('Keep');
  store.set('dawnstar_version', '2');
  const dataIn = { version: '2', character: JSON.stringify({ name: 'New' }) };
  const bundle = { format: 'dawnstar-save', version: 2, date: 'x', checksum: checksum(dataIn), data: dataIn };
  // No classStats: the migration has to fail.
  const result = applyImport(bundle, {});
  assert.equal(result.ok, false);
  assert.equal(save.loadCharacter().name, 'Keep');
  assert.equal(store.get('dawnstar_version'), '2');
});

test('other features can add keys to the allowlist', () => {
  allowExportKey('achievements');
  allowExportKey('Bad Key!');
  assert.ok(exportKeys().includes('achievements'));
  assert.ok(!exportKeys().includes('Bad Key!'));
});

test('the Original default keeps the single slot behaviour', () => {
  assert.equal(save.isOriginal(), true);
  play('Ann');
  save.writeSaveSlot();
  assert.equal(save.loadSaveSlot().character.name, 'Ann');
});
