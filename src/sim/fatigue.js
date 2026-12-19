// Fatigue rules for real-time play (docs/spec/realtime.md, sections 3, 4, 6).
// Pure functions; they mutate the player object passed in.
//
// player = {
//   fatigue, maxFatigue,
//   endurance, enduranceBonus,  // END attribute and its buff component (bonus may be omitted)
//   ailments,                   // bit (id - 1) set while ailment id is active
// }

export const AILMENT_FROST_LIMBS = 1;
export const STEP_COST = 1;
export const MELEE_COST = 7;
export const CAST_COST = 5;

export const costMultiplier = (player) =>
  (player.ailments & (1 << (AILMENT_FROST_LIMBS - 1))) ? 3 : 1;

// Every movement, turning included, is refused at 0.
export const canMove = (player) => player.fatigue > 0;

function spend(player, base) {
  player.fatigue = Math.max(player.fatigue - base * costMultiplier(player), 0);
}

// Call for a successful forward, back or strafe step. Turns are free.
export const spendStep = (player) => spend(player, STEP_COST);
export const spendMelee = (player) => spend(player, MELEE_COST);
export const spendCast = (player) => spend(player, CAST_COST);

// Once per tick. actionTaken: a move or turn was requested (even if blocked),
// an attack was executed, or a cast passed its magicka and cooldown checks.
export function regenFatigue(player, elapsedMs, actionTaken = false) {
  if (actionTaken) return;
  const gain = Math.floor(elapsedMs * (player.endurance + (player.enduranceBonus ?? 0)) / 2000);
  player.fatigue = Math.min(player.fatigue + gain, player.maxFatigue);
}
