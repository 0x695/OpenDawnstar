// The one player record (docs/spec/state.md): made from a class table row, saved
// as it is, and worked on directly by the rule modules.
// Pure: no DOM, storage, timers or Math.random.

import { createStats } from './advance.js';
import { startingSpells } from './magic.js';

export const STARTING_GOLD = 50; // the original's
export const EXTRA_STARTING_GOLD = 100; // this port's, with Original off

// row: the class's charin.json `classStats` row. The pack starts empty:
// inventory.grantStartingItems() fills it.
export function createPlayer(name, row, gold = STARTING_GOLD) {
  const stats = createStats(row);
  return {
    name,
    gold,
    ...stats,
    ...startingSpells(stats.skillPairs),
    ailments: 0,
    spellDurations: new Array(25).fill(0),
    combatStarted: false,
    increaseHarm: false,
    increaseArmor: false,
    safeCamp: false,
    starFrost: false,
    inventory: [],
    giftPoints: 0,
    warpMark: null,
    specialEncounterResolved: false,
  };
}
