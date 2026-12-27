// The touch and Android pieces: hold to repeat, the pad under a finger, the back
// button and platform detection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, installLocalStorage } from './helpers.js';

installLocalStorage();
installDom();
const { createRepeater, bindPadButton, HOLD_DELAY_MS } = await import('../src/hold.js');
const { backAction } = await import('../src/back.js');
const { isAndroidApp } = await import('../src/platform.js');

function clocked() {
  const clock = { t: 0 };
  return { clock, repeater: createRepeater({ now: () => clock.t }) };
}

test('a held step repeats on every tick after the delay, until released', () => {
  const { clock, repeater } = clocked();
  repeater.press('a', 'forward');
  clock.t = HOLD_DELAY_MS - 1;
  assert.equal(repeater.due(250), null, 'a tap is one step');
  clock.t = 500;
  assert.equal(repeater.due(250), 'forward');
  clock.t = 750;
  assert.equal(repeater.due(250), 'forward');
  repeater.release('a');
  clock.t = 1000;
  assert.equal(repeater.due(250), null);
});

test('a held turn repeats every second tick', () => {
  const { clock, repeater } = clocked();
  repeater.press('a', 'turnLeft');
  const asked = [];
  for (clock.t = 250; clock.t <= 1500; clock.t += 250) asked.push(repeater.due(250));
  assert.deepEqual(asked, [null, 'turnLeft', null, 'turnLeft', null, 'turnLeft']);
});

test('the last button wins, and clear stops everything', () => {
  const { clock, repeater } = clocked();
  repeater.press('a', 'forward');
  repeater.press('b', 'back');
  clock.t = 1000;
  assert.equal(repeater.due(250), 'back');
  repeater.release('b');
  assert.equal(repeater.due(250), 'forward');
  repeater.clear();
  assert.equal(repeater.due(250), null);
});

function fakeButton() {
  const listeners = {};
  return {
    id: 'tp',
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    fire(type, event = {}) { for (const fn of listeners[type] ?? []) fn({ pointerId: 1, ...event }); },
  };
}

test('a finger acts once on press; a mouse and the keyboard act on click', () => {
  const button = fakeButton();
  let presses = 0;
  const { clock, repeater } = clocked();
  bindPadButton(button, () => presses++, { repeater, move: 'forward' });

  button.fire('pointerdown', { pointerType: 'touch' });
  assert.equal(presses, 1);
  button.fire('pointerup', { pointerType: 'touch' });
  button.fire('click', { detail: 1 });
  assert.equal(presses, 1, 'the click after a touch is dropped');

  button.fire('pointerdown', { pointerType: 'mouse' });
  button.fire('click', { detail: 1 });
  assert.equal(presses, 2);
  clock.t = 1000;
  assert.equal(repeater.due(250), null, 'the mouse does not repeat');
  button.fire('click', { detail: 0 });
  assert.equal(presses, 3);
});

test('a cancelled touch stops the repeat', () => {
  const button = fakeButton();
  const { clock, repeater } = clocked();
  bindPadButton(button, () => {}, { repeater, move: 'forward' });
  button.fire('pointerdown', { pointerType: 'touch' });
  button.fire('pointercancel');
  clock.t = 1000;
  assert.equal(repeater.due(250), null);
});

test('the back button', () => {
  assert.equal(backAction({ screen: 'Main Menu', hasOk: true, entries: 6 }), 'leave');
  assert.equal(backAction({ screen: 'Inventory', hasBack: true, hasOk: true, entries: 2 }), 'back');
  assert.equal(backAction({ screen: 'Quit?', hasNo: true, hasOk: true, entries: 2 }), 'no');
  assert.equal(backAction({ screen: 'Stats', hasOk: true }), 'ok');
  assert.equal(backAction({ screen: 'Level Up', hasOk: true, entries: 3 }), 'swallow');
  assert.equal(backAction({ dungeon: true }), 'options');
  assert.equal(backAction({ paused: true, dungeon: true }), 'resume');
  assert.equal(backAction({}), 'leave');
});

test('the Android app is told apart by its user agent', () => {
  assert.equal(isAndroidApp('Mozilla/5.0 (Linux; Android 14) OpenDawnstarAndroid'), true);
  assert.equal(isAndroidApp('Mozilla/5.0 (Linux; Android 14)'), false);
});
