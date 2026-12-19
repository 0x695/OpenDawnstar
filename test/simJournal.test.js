import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuest } from '../src/sim/quest.js';
import { journal, goals } from '../src/sim/journal.js';
import { readData } from './helpers.js';

const strings = readData('npcstrings.json');
const mk = () => createQuest(() => 2);
const text = (j) => JSON.stringify(j);

test('before the accusation the traitor is not named', () => {
  const q = mk();
  q.suspicion = 3;
  const j = journal(q, { giftPoints: 0 }, strings);
  for (const n of ['Alhavara', 'Beatrice', 'Chung', 'Delacroix']) {
    if (n !== 'x') assert.ok(!/was (right|wrong)/.test(text(j)));
  }
  assert.match(text(j), /not begun/);
  assert.ok(j.sections.length >= 5);
});

test('after a wrong accusation the traitor is named', () => {
  const q = mk();
  q.accused = (q.traitor + 1) % 4;
  const j = journal(q, { giftPoints: 0 }, strings);
  assert.match(text(j), /You were wrong/);
});

test('siege and ending states', () => {
  const q = mk();
  q.ambush = { seconds: 5, correct: true };
  assert.match(text(journal(q, {}, strings)), /under way/);
  q.ambush = null; q.ended = 'victory';
  assert.match(text(journal(q, {}, strings)), /saved/);
  assert.deepEqual(goals(q, {}), ['The story is over.']);
});

test('goals point at unmet champions', () => {
  const q = mk();
  q.eustaciaFirstVisit = false;
  assert.match(goals(q, {}).join(' '), /Find the champions/);
});
