import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/sim/messages.js';

test('only a higher priority replaces; negative always does', () => {
  const popup = m.createPopup();
  assert.ok(m.showMessage(popup, m.MESSAGES.creatureAttacks));
  assert.equal(m.showMessage(popup, m.MESSAGES.creatureDead), false);
  assert.equal(m.showMessage(popup, m.MESSAGES.creatureAttacks), false);
  assert.ok(m.showMessage(popup, m.MESSAGES.severalItems));
  assert.equal(popup.priority, 10);
  assert.ok(m.showMessage(popup, m.MESSAGES.noSpells));
});

test('expires after more than 3000 ms', () => {
  const popup = m.createPopup();
  m.showMessage(popup, m.namedMessage('Bandit'));
  m.tickPopup(popup, 3000);
  assert.ok(popup.lines);
  m.tickPopup(popup, 1);
  assert.equal(popup.lines, null);
  assert.ok(m.showMessage(popup, m.MESSAGES.chest));
});
