import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, installLocalStorage } from './helpers.js';

installLocalStorage();
installDom();
const c = await import('../src/controls.js');

test('default bindings are the original keys', () => {
  const b = c.defaultBindings();
  assert.deepEqual(b.forward, ['arrowup', 'w', '2']);
  assert.deepEqual(b.act, [' ', 'enter']);
  assert.deepEqual(b.options, ['7', 'o', 'escape']);
  assert.deepEqual(b.map, ['*', 'm']);
  const all = Object.values(b).flat();
  assert.equal(new Set(all).size, all.length, 'no key shared');
});

test('bindKey replaces an action key and refuses conflicts', () => {
  const b = c.defaultBindings();
  const ok = c.bindKey(b, 'cast', 'X');
  assert.ok(ok.ok);
  assert.deepEqual(ok.bindings.cast, ['x']);
  assert.deepEqual(b.cast, ['3', 'f'], 'input not mutated');
  const bad = c.bindKey(b, 'cast', 'w');
  assert.deepEqual(bad, { ok: false, conflict: 'forward' });
  assert.ok(c.bindKey(b, 'cast', '3').ok, 'own key is fine');
});

test('resolveBindings overlays and survives bad data', () => {
  assert.deepEqual(c.resolveBindings(null), c.defaultBindings());
  assert.deepEqual(c.resolveBindings('x'), c.defaultBindings());
  const r = c.resolveBindings({ cast: ['x'], camp: [], attack: 'z', act: ['w'] });
  assert.deepEqual(r.cast, ['x']);
  assert.deepEqual(r.camp, ['0', 'c']);
  assert.deepEqual(r.attack, ['1']);
  // forward claims w too, but act was processed later: act wins nothing, conflict dropped
  const all = Object.values(r).flat();
  assert.equal(new Set(all).size, all.length);
});

test('a key freed by a custom binding is not kept twice', () => {
  const r = c.resolveBindings({ cast: ['f', 'x'] });
  assert.deepEqual(r.cast, ['f', 'x']);
  const all = Object.values(r).flat();
  assert.equal(new Set(all).size, all.length);
});

test('keyMap maps keys to handlers', () => {
  const calls = [];
  const map = c.keyMap({ forward: () => calls.push('f'), act: () => calls.push('a') }, c.defaultBindings());
  map.w(); map[' ']();
  assert.deepEqual(calls, ['f', 'a']);
  assert.equal(map.q, undefined);
});

test('keyName', () => {
  assert.equal(c.keyName(' '), 'Space');
  assert.equal(c.keyName('arrowup'), 'Up');
  assert.equal(c.keyName('w'), 'W');
  assert.equal(c.keyName('enter'), 'Enter');
});

test('classifySwipe', () => {
  assert.equal(c.classifySwipe(0, -60, 100), 'up');
  assert.equal(c.classifySwipe(0, 60, 100), 'down');
  assert.equal(c.classifySwipe(-60, 5, 100), 'left');
  assert.equal(c.classifySwipe(60, -5, 100), 'right');
  assert.equal(c.classifySwipe(2, 3, 120), 'tap');
  assert.equal(c.classifySwipe(2, 3, 900), null, 'long press');
  assert.equal(c.classifySwipe(15, 15, 100), null, 'too short');
  assert.equal(c.classifySwipe(50, 45, 100), null, 'diagonal');
});

test('keys that pause, open the map or the journal cannot be bound', async () => {
  const { bindKey, defaultBindings } = await import('../src/controls.js');
  for (const key of ['p', 'N', 'j']) {
    const r = bindKey(defaultBindings(), 'attack', key);
    assert.equal(r.ok, false);
    assert.equal(r.conflict, 'reserved');
  }
});
