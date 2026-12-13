# Shared state contract

The rule modules in `src/sim/` all work on these shapes. Change this file when a
shape changes.

## Player

```
{
  name, classIndex, raceIndex,
  gold, level, levelXp, levelUpPending,
  attrs:     [8 numbers],   // STR, INT, WIL, AGI, SPD, END, PER, LUC
  attrBonus: [8 numbers],   // from effects; 0 by default
  attrMarks: [8 booleans],  // attributes offered at the next level-up
  magickaFactor,            // charin.json row[10]
  hp, maxHp, magicka, maxMagicka, fatigue, maxFatigue,
  skillPairs: [14 x [rank, cap, xp]],
  knownSpellIds: [ids 1..25], readiedSpell,
  ailments,                 // bit (id - 1) per ailment 1..8
  spellDurations: [25],     // >0 seconds left; -1, -2, -4 as in character.md section 3
  combatStarted,            // makes -2 effects active
  increaseHarm, increaseArmor, safeCamp, starFrost,
  inventory: [ { id, equipped, uid, byte } ],  // id is 1-based; at most 24
  giftPoints,
  warpMark,                 // { level, x, y, facing } or null
  specialEncounterResolved,
}
```

`byte` is the per-instance byte: the spell id of a scroll, otherwise 0.

## World

`world.level(n)` (see `src/sim/world.js`) holds `tiles`, `monsters` and `chests`.
Dropped bags are `level.bags`: `[ { x, y, items: [entry], fromPlayer } ]`, with
entries shaped like inventory entries. There is at most one bag per tile.

## Conventions

Rule modules are pure: no DOM, storage, timers or `Math.random`. Chance comes
from `roll(n)`, which returns 1..n. Time comes in as arguments. Data tables are
passed in, not fetched.
