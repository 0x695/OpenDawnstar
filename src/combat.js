// The opposed percentile roll the quest uses. Fighting itself is in
// sim/combat.js.

function lingoRandom(bound) {
  return 1 + Math.floor(Math.random() * bound);
}

/** j.d(int,int) — opposed percentile roll, returns 0..3. */
export function contest(chanceA, chanceB) {
  const rollB = lingoRandom(100);
  const rollA = lingoRandom(100);
  const defender = rollB <= chanceB;
  const attacker = rollA <= chanceA;
  if (attacker && !defender) return 3;
  if (attacker && defender) return rollA >= rollB ? 2 : 1;
  if (!attacker && !defender) return rollA >= rollB ? 2 : 1;
  return 0;
}
