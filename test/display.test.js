import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, installLocalStorage } from './helpers.js';

installLocalStorage();
installDom();
const { computeScale, hudColors, textMultiplier, HUD_COLORS } = await import('../src/display.js');

test('auto scale fits and snaps to whole device pixels from 2x up', () => {
  assert.equal(computeScale({ width: 1920, height: 1080 }), 5);
  assert.equal(computeScale({ width: 1920, height: 1080, dpr: 1.5 }), 7 / 1.5 * 1.5 === 7 ? 7 / 1.5 : 0);
  assert.equal(computeScale({ width: 390, height: 844 }), 390 / 176 >= 2 ? 2 : 390 / 176);
  assert.ok(computeScale({ width: 320, height: 480 }) < 2);
});

test('fixed scales never exceed the window; fill uses it all', () => {
  assert.equal(computeScale({ width: 1920, height: 1080, mode: '3x' }), 3);
  assert.equal(computeScale({ width: 400, height: 1000, mode: '3x' }), 400 / 176);
  assert.equal(computeScale({ width: 1000, height: 1000, mode: 'fill' }), 1000 / 208);
});

test('reserve and pad shrink the fit', () => {
  const full = computeScale({ width: 1000, height: 1000, mode: 'fill' });
  assert.ok(computeScale({ width: 1000, height: 1000, mode: 'fill', reserve: 300 }) < full);
});

test('palettes and text sizes', () => {
  assert.equal(hudColors('off'), HUD_COLORS.off);
  assert.equal(hudColors('nonsense'), HUD_COLORS.off);
  assert.deepEqual(HUD_COLORS.off, { back: '#ff0', hp: '#f00', mag: '#0f0', fat: '#00f' });
  assert.equal(textMultiplier('normal'), 1);
  assert.ok(textMultiplier('large') > 1 && textMultiplier('small') < 1);
});
