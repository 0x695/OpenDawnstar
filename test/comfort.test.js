// Volume steps, game speed, and pause. The clock is driven by mock timers.
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, installLocalStorage } from './helpers.js';

let store;
beforeEach(() => { store = installLocalStorage(); });

installDom();
const comfort = await import('../src/comfort.js');
const audio = await import('../src/audio.js');
const realtime = await import('../src/realtime.js');
const settings = await import('../src/settings.js');
const save = await import('../src/save.js');
const { TICK_MS } = await import('../src/sim/step.js');

test('volume cycles 0, 20, ... 100 and wraps back to 0', () => {
  assert.equal(audio.nextVolume(0), 20);
  assert.equal(audio.nextVolume(80), 100);
  assert.equal(audio.nextVolume(100), 0);
  assert.equal(audio.nextVolume(55), 80);
  assert.equal(audio.nextVolume(undefined), 0);
});

test('volume gain is a clamped fraction of the percent', () => {
  assert.equal(audio.volumeGain(100), 1);
  assert.equal(audio.volumeGain(50), 0.5);
  assert.equal(audio.volumeGain(0), 0);
  assert.equal(audio.volumeGain(250), 1);
  assert.equal(audio.volumeGain('loud'), 1);
});

test('the stored volume defaults to 100 and ignores junk', () => {
  assert.equal(audio.volumePercent(), 100);
  settings.setSetting('volume', 40);
  assert.equal(audio.volumePercent(), 40);
  settings.setSetting('volume', 'x');
  assert.equal(audio.volumePercent(), 100);
});

test('game speed cycles 0.5x, 1x, 1.5x, 2x and wraps', () => {
  assert.equal(realtime.nextSpeed(0.5), 1);
  assert.equal(realtime.nextSpeed(1), 1.5);
  assert.equal(realtime.nextSpeed(2), 0.5);
  assert.equal(realtime.nextSpeed(7), 1);
});

test('the tick interval scales with speed, and Original stays at 1x', () => {
  assert.equal(realtime.clockIntervalMs(1, false), TICK_MS);
  assert.equal(realtime.clockIntervalMs(0.5, false), 500);
  assert.equal(realtime.clockIntervalMs(1.5, false), 167);
  assert.equal(realtime.clockIntervalMs(2, false), 125);
  assert.equal(realtime.clockIntervalMs(2, true), TICK_MS);
});

test('an unknown stored speed is read as 1x', () => {
  settings.setSetting('speed', 3);
  assert.equal(realtime.gameSpeed(), 1);
  settings.setSetting('speed', 2);
  assert.equal(realtime.gameSpeed(), 2);
});

test('P pauses only with a clock running and Original off', () => {
  const base = { key: 'p', original: false, clockRunning: true };
  assert.equal(comfort.pauseKeyAction(base), 'pause');
  assert.equal(comfort.pauseKeyAction({ ...base, key: 'P' }), 'pause');
  assert.equal(comfort.pauseKeyAction({ ...base, clockRunning: false }), null);
  assert.equal(comfort.pauseKeyAction({ ...base, original: true }), null);
  assert.equal(comfort.pauseKeyAction({ ...base, ctrl: true }), null);
  assert.equal(comfort.pauseKeyAction({ ...base, repeat: true }), null);
  assert.equal(comfort.pauseKeyAction({ ...base, key: 'x' }), null);
});

test('while paused any plain key resumes, Escape included', () => {
  assert.equal(comfort.pauseKeyAction({ key: 'Escape', paused: true }), 'resume');
  assert.equal(comfort.pauseKeyAction({ key: '1', paused: true }), 'resume');
  assert.equal(comfort.pauseKeyAction({ key: 'r', ctrl: true, paused: true }), null);
});

test('startClock ticks at the speed setting and stops while paused', () => {
  save.setOriginal(false);
  settings.setSetting('speed', 2);
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const ticks = [];
    const stop = realtime.startClock((ms) => ticks.push(ms));
    mock.timers.tick(250);
    assert.deepEqual(ticks, [TICK_MS, TICK_MS]);

    realtime.setClockPaused(true);
    mock.timers.tick(1000);
    assert.equal(ticks.length, 2);
    assert.equal(realtime.isClockPaused(), true);

    realtime.setClockPaused(false);
    mock.timers.tick(125);
    assert.equal(ticks.length, 3);
    stop();
    assert.equal(realtime.clockCount(), 0);
  } finally {
    mock.timers.reset();
  }
});

test('pausing with no clock running does nothing', () => {
  assert.equal(realtime.setClockPaused(true), false);
  assert.equal(realtime.isClockPaused(), false);
});

test('Original keeps the clock at 1x', () => {
  save.setOriginal(true);
  settings.setSetting('speed', 2);
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const ticks = [];
    const stop = realtime.startClock((ms) => ticks.push(ms));
    mock.timers.tick(250);
    assert.equal(ticks.length, 1);
    stop();
  } finally {
    mock.timers.reset();
  }
});

test('a held key (auto-repeat) does not resume a paused game', async () => {
  const { pauseKeyAction } = await import('../src/comfort.js');
  assert.equal(pauseKeyAction({ key: 'w', paused: true, repeat: true }), null);
  assert.equal(pauseKeyAction({ key: 'w', paused: true }), 'resume');
});
