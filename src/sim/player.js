// The one player record (docs/spec/state.md): made from a class table row, saved
// as it is, and worked on directly by the rule modules.
// Pure: no DOM, storage, timers or Math.random.

import { createStats } from './advance.js';
import { startingSpells } from './magic.js';

// The original starts with 50; 100 is a deliberate choice of this port.
export const STARTING_GOLD = 100;

// row: the class's charin.json `classStats` row. The pack starts empty:
// inventory.grantStartingItems() fills it.
export function createPlayer(name, row) {
  const stats = createStats(row);
  return {
    name,
    gold: STARTING_GOLD,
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
