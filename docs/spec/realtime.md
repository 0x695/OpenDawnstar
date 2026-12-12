# Real-time play: behaviour specification

Scope: how the original 2003 game behaves while the 3D view is live. Written in our own words from a renamed decompilation. Citations are `File.method` in that reference. `UNCERTAIN` marks anything inferred, unverified, or suspected to be a renaming or decompilation error. Verify those in an emulator before treating them as fact.

Notation:

- `R(n)`: uniform integer 1..n.
- `clamp(v)`: limit to 10..95 unless another range is given.
- `mon[i]`: the 17-byte monster stat row. `[2]` caps the skill difference, `[3]` base hit chance, `[4]` versus player stealth, `[5]` damage base, `[6]` defence chance, `[7]` versus player weapon damage, `[8]` armour, `[9]` spell defence, `[10]` spell evasion, `[11]` ailment inflicted (1-based, 0 = none), `[14]` max HP, `[15]` drop chance, `[16]` loot row.

## 1. Main loop (GameCanvas.run)

One thread, target period 250 ms. Logic and rendering both run at 4 Hz.

```
loop:
  if a menu screen is up: repaint if asked, sleep 100
  else if paused: sleep 250; continue        (the frame clock is NOT updated)
  else:
    actionTaken = false
    if camping: run the camp state machine (section 9); skip the tick until it ends
    else if dying or dead: run the death state machine (section 10); skip the tick
    else tick:
      1. monster tick (section 7); may set minimap-dirty and "Creature attacks!"
      2. consume at most one queued player request (section 2)
      3. death check, then fatigue regeneration if no action was taken
      4. if a level-up is pending: pause and open the level-up screen
      5. rebuild the visible-object slots
      6. redraw the minimap if dirty
  repaint
  sleep up to 250 ms total
  elapsed = now - previous
  decrement ailment timers by elapsed
  accumulate elapsed; above 1000 ms subtract 1000 and run the per-second step (once per iteration at most)
  hide the popup if it is older than 3000 ms
```

Per-second step (`GameCanvas.tickPerSecond`): spell effect durations, ailment damage, ambush waves. It runs during camping and death too, but not while paused.

Quirk: because the clock is not refreshed while paused, the first tick after closing a menu sees an `elapsed` equal to the whole menu time, so fatigue refills. UNCERTAIN whether a narrowing to 16 bits corrupts very long pauses.

## 2. Input and HUD context (GameCanvas.keyPressed, dispatchTickActions)

No key repeat and no hold-to-walk. Keys set request flags that the next tick consumes (0-250 ms latency).

| Key | Request | Condition |
|---|---|---|
| 1 | melee attack | context 1 |
| 2 or Up | step forward | |
| 8 or Down | step back | |
| Left / Right | turn 90 degrees | |
| 4 / 6 | strafe left / right | |
| 3 | cast ready spell | |
| 5 | cycle ready spell | |
| 7 | options menu | |
| 9 | interact | context 2 |
| 0 | camp | context 0 |
| * | toggle minimap zoom | |

- Priority, one request per tick: camp, interact, cast, cycle, attack, options, key 9 no-op, movement. Lower requests stay pending.
- There is one pending movement slot; the last press wins.
- After the request, the monster ahead is re-read and a dead one is resolved.
- After camping or respawn, a queued move is delayed one tick, not discarded.

Context: 1 if a monster is on the tile straight ahead (even across a level border); else 2 if a chest or NPC is directly ahead; else 0. Chest and NPC are re-checked on movement and on returning to the screen; the monster every tick.

## 3. Movement (Player.move, commitMove, computeMoveTarget, isWalkable)

Tile bits: 1 wall, 2 monster, 4 dropped bag, 8 camp-warp square, 16 chest, 32 NPC or shop, 64 gate marker.

- The player is blocked by walls, NPCs and monsters. Chests and bags do not block.
- Facing 1 N, 2 E, 3 S, 4 W. Turning right adds 1.
- At fatigue 0 or less, every movement is refused, turning included.
- A successful step costs 1 fatigue (3 with Frost Limbs). Turns are free.
- Strafe is turn, step, turn back, all in one tick. A failed step still turns back. If the step spends the last fatigue, the turn back is refused and the player ends rotated 90 degrees. A step that teleports skips the turn back.
- Level borders use a per-level neighbour table [N, E, S, W]. The crossing coordinate wraps to 0 or width-1. When either side is level 1 (19x19 against 35x35), the other axis shifts by (targetSize - currentSize) / 2. The target tile must be walkable. A level-name popup shows.
- Stepping forward or back onto a bag picks up every item that fits. A gift-category item adds its subtype to the gift-point total unless its record flag already says it was counted. Popup: the item name, or "Several items!".
- Stepping forward or back onto a camp-warp square stores a return mark (level, x, y, facing) and moves the player to level 1 (13,6) facing W.
- New game: level 1 (9,9) facing N. Respawn and warp home: level 1 (13,6) facing W.

## 4. Fatigue, regeneration, derived stats (Player.tickFatigueRegen, recalcMaxStats)

- Regeneration happens only on ticks with no action (move, turn, executed attack, or a cast that passed the magicka and cooldown checks).
- `gain = floor(elapsedMs * (END + END bonus) / 2000)`, capped. At 250 ms this is `floor(END/8)`.
- No passive HP or magicka regeneration (Camp Magicka effect excepted, UNCERTAIN details).
- Max HP `(STR+END)/2`; max magicka `classFactor*INT/4`; max fatigue `STR+WIL+AGI+END`.
- A melee attack costs 7 fatigue only when the roll is not a miss (x3 Frost Limbs; free during Blood Spirit). A cast costs 5 (x3). Attacks are allowed at 0 fatigue.
- Below 7 fatigue, `skillValue` is reduced by 1. The bonus column used for hit chance is unaffected.

## 5. Cooldowns and casting (GameCanvas.processAttack, processSpellCast)

- Attack: needs a target and 500 ms since the last attack (two ticks). Otherwise the press is dropped.
- Spell: its own 500 ms timer. Order: invalid id drops; magicka cost above current magicka shows "Not enough magicka!"; then the cooldown check. An offensive spell (school 2) with no target shows "No monster here!" but still consumes the cooldown and counts as an action.
- Key 5 cycles known spells in id order with wrap; popup shows the name or "No spells!".

## 6. Melee

### 6.1 Outcome roll (Player.rollOutcome)

```
rollOutcome(atk, def):
  a = R(100); d = R(100)
  defOk = a <= def ; atkOk = d <= atk
  atkOk and not defOk -> 3   (critical)
  defOk and not atkOk -> 0   (miss, the only miss)
  otherwise           -> 2 if d >= a else 1
```

### 6.2 Skill terms (Player.skillValue, skillBonus, gainSkillExp)

- `skillValue(i, withAttr)`: rank, plus governing-attribute bonus / 3 if requested; plus the skill 1 rank when i is 11 and effect 3 (Deft Security) is active; -1 below 7 fatigue; +4 with the StarFrost bonus.
- `skillBonus(i)`: the second number of the class table pair (our code calls it `cap`).
- Skill experience: add 1; while experience is above 10, subtract 10, raise rank, flag the governing attribute, add level progress. At 10 progress a level-up is pending. The level-up screen gives +3, +2, +1 to three attributes chosen among the flagged ones and recomputes maxima without healing.

### 6.3 Player to monster (Player.attack, weaponDamage, attackAccuracy)

```
power = weaponDamage()
diff  = min(power - mon[7], mon[2])   (+ monster Righteousness mark if effect 10)
def   = clamp(mon[6] - 5*diff)
atk   = clamp(attackAccuracy() + 5*diff)
o     = rollOutcome(atk, def); miss on 0
armor = mon[8]   (minus Harm Armor amount if effect 13)
if o == 1: armor *= 2
dmg = weaponDamage(); if o == 3: dmg *= 2
raw = max(dmg - armor, 4)
monsterHp -= min(hp, floor(raw * mon[14] / 100))     (damage is a percentage of max HP)
if o >= 2: weapon skill gains 1 experience
```

- `weaponDamage`: Doom Hammer gives `5 + skillValue(4)`; else Daedric Weapon gives `20 + skillValue(3)`; else item column 3 of the weapon (0 if none). Then Frenzy adds `10 + skillValue(1)`, and the Increase Harm buff adds 25.
- `attackAccuracy`: with Daedric or Doom Hammer, the bonus of the best among skills 0, 2, 8, 12; else the bonus of the weapon's skill (axe 0, blunt 2, long sword 8, other 12); 20 unarmed.
- The player's weapon skill rank does not enter the melee roll, only the bonus column.
- Blood Spirit adds a second hit of `floor(max(amount,4) * mon[14] / 100)`. UNCERTAIN whether that damage persists.
- Grievous Harm: each non-miss attack and each cast costs `max(1, floor(2*maxHP/100))` HP.

### 6.4 Monster to player (Monster.tick)

The relevant player skill is the armour skill of the item in equip slot 1. In our item data slot 1 is the body armour (heavy skill 5 or light skill 7). Reference comments call it a shield slot; UNCERTAIN.

```
stealth = that skill's skillValue (rank form), 0 with no item
diff    = min(stealth - mon[4], mon[2])
atk     = clamp(mon[3] - 5*diff)                      (monster)
eva     = clamp((that skill's bonus, or 20) + 5*diff) (player)
a = R(100) against atk, b = R(100) against eva
monster only -> 3; player only -> 0 (miss); both or neither -> 2 if a >= b else 1
defence = armorValue(); if outcome 1: defence *= 2
power   = max(mon[5] - defence, 4)
damage  = floor(power * playerMaxHP / 100); HP floors at 0
```

- If the player's roll succeeded but the monster still hit, the player's WEAPON skill gains experience.
- On outcome 3, with `R(100) <= 30` and `mon[11] > 0`, the player gets ailment `mon[11]`. Snow Mirage also spawns 3 monsters; Troll Thirst and Glacier Curse start 30000 ms timers.
- `armorValue = floor((4*s1 + 2*s2 + 2*s3 + s4 + s5) / 10)` over item column 3 of slots 1-5; plus `10 + skillValue(1)` with Shield; plus `10 + skillValue(6)` with Sanctuary; plus 15 with Increase Armor.

## 7. Monster AI (Dungeon.tickNearbyMonsters, Monster.chase, move, tick)

- Each tick scans offsets -3..3 around the player on the current level only, Manhattan distance 1..3, x ascending. Others are frozen. No wandering, no line-of-sight test.
- Distance 1: attack logic. Distance 2-3: chase.
- Chase: a counter starts at 0. When 0, attempt a step and set 1; values 1-3 increment; at 4 or more reset to 0. One step per 5 ticks (1.25 s); a new monster steps at once. Chasing resets the attack wind-up.
- Step choice: the axis with the larger distance first (tie: coin flip), then the other axis.
- Monsters are blocked by walls, monsters, camp squares, NPCs and the stairway tiles (17,5), (30,17), (17,30), (5,17) where that level has stairs in that direction. Chests and bags do not block. They never leave the level.
- A monster that moves to a not-yet-scanned offset can be processed twice in one tick.
- Attack: first adjacent tick stores a timestamp; once more than 800 ms have passed it attacks and restamps, hit or miss. So the first blow lands about 1000 ms after contact, then about every 1 s. A monster that left range in wind-up without chasing strikes at once on return.
- A monster across a level border can be targeted but never attacks.
- A monster is drawn and shown on the minimap only after it has been placed in a visible slot once ("seen" flag).

## 8. Spawning, death of a monster

- Spawn near (x,y) tries (x-1,y), (x+1,y), (x,y-1), (x,y+1), (x,y+3), first walkable (DungeonGenerator/Player.trySpawnMonsterNear).
- Spawn argument (Monster.spawn): 41 or 42 forces that type; negative uses the level's tier; other positive values override the TIER index, not the type. Bucket from `R(10)`: 1-4, 5-7, 8-9, 10 pick column 1-4.
- Level to tier, levels 2..37: 1,5,9,13,14,15,22,23,24,2,6,10,19,20,21,31,32,33,3,7,11,16,17,18,28,29,30,4,8,12,25,26,27,34,35,36 (level 1 uses tier 1).
- Tier table, tiers 1..37, four monster types each:
  1:1,2,1,3  2:6,7,8,6  3:1,2,3,1  4:6,7,8,7  5:3,4,11,12  6:8,9,11,12  7:3,4,12,13  8:8,9,12,13  9:4,5,12,13  10:9,10,12,13  11:4,5,13,14  12:9,10,13,14  13:12,13,4,5  14:12,13,9,10  15:13,14,15,16  16:14,15,16,17  17:15,16,17,18  18:16,17,18,21  19:17,18,19,26  20:18,19,20,21  21:19,20,26,27  22:21,22,26,27  23:21,22,27,28  24:22,23,27,28  25:22,23,28,29  26:23,24,28,29  27:23,24,29,30  28:24,25,29,30  29:26,27,28,31  30:27,28,31,32  31:28,29,32,33  32:29,30,33,34  33:31,32,34,35  34:32,33,36,37  35:34,35,37,38  36:38,39,40,35  37:38,39,40,35
- Types 6-8 are undead.
- On death (ESGame / GameCanvas.resolveMonsterDeath): type 41 marks the special encounter resolved; type 42 is victory; otherwise with `R(100) <= mon[15]` a loot bag drops on its tile (Item.rollLoot). Under Troll Thirst the kill heals `floor(3*maxHP/10)`. "Creature is dead!" is usually rejected by the popup priority rule.

## 9. Camping and ambush (GameCanvas.enterCampState, run; Player.rest)

- Key 0 in context 0. Refused with "Cannot Camp!" if any monster is drawn in any visible slot.
- Mode: normal; safe if the Safe Camping buff is set; roamer (10% when level > 3 and the special encounter is unresolved, overriding the buff); level 1 is always safe.
- Black screen with "CAMPING". Normal: after 2500 ms, 10% disturbed, otherwise continue. Roamer: disturbed at 2500 ms by type 41. Complete at 5000 ms.
- Disturbed: partial rest, a monster spawns beside the player, "Rest disturbed!". Complete: full rest, "Rest complete!".
- Rest (Player.rest): restore the missing HP, magicka and fatigue; disturbed gives 2/3; Winter Worn gives 3/4 of that. Clears Increase Harm, Increase Armor, Safe Camping. 10% to lose one item id 96. Each ailment except 4 and 5 is cured with 25%. Effect durations stay. Monsters do not tick while camping.

Ambush waves (GameCanvas.tickPerSecond; ESGame screen ids 66/67). These follow the traitor accusation, not overstaying: the player is placed at level 1 (9,9), a seconds counter starts at 1 and the special encounter is marked resolved. A correct accusation also grants the StarFrost bonus and the lighter schedule. Format is second:tier.

- Correct: 3:4, 20:16, 35:7, 38:18, 53:12, 68:20, 70:22, 85:24, 100:26, 115:28, 117:30, 127:31, 132:32.
- Wrong: 5:4, 16:16, 28:8, 38:20, 42:21, 55:22, 66:23, 77:24, 88:25, 99:26, 105:27, 115:28, 118:29, 127:30, 132:31.
- Second 140: type 42, the final boss.

Positions are random with x, y = R(17)+1, retried until placed. After a spawn, more than 5 monsters on the current level is game over; otherwise "Enemy arrived!". UNCERTAIN behaviour if the player leaves town.

## 10. Death and respawn (GameCanvas.processIdleTick, run; Player.resetState)

- HP at 0 or below after the tick's actions: next iteration shows a black "You're Dead!" screen and clears the popup.
- After 5000 ms: HP, magicka and fatigue go to max; every non-equipped item is removed, gift items included in the decompilation (UNCERTAIN: UESP says gift items are kept; verify); StarFrost bonus, ailments, timers, effects and buffs cleared; position level 1 (13,6) facing W. Gold, level, skills, gift-point total and the camp mark stay. Eustacia gives a one-off death greeting. Monsters keep their damage.
- New character: gold 50 (Player.applyClassTemplate). Starting item ids by class order (Barbarian, Battlemage, Knight, Nightblade, Rogue, Sorcerer, Spellsword): {1,27}, {7,27}, {7,22}, {17,27}, {12,22}, {17,27}, {12,22}. Traitor = R(4)-1. UNCERTAIN: our port deliberately uses 100 gold.

## 11. Spells and ailments as they affect real time

Owned mostly by the spells spec. Points that matter here:

- Effect durations count down once per SECOND, not per move. -1 and -2 do not decrement; -2 lasts while the target lives. Daedric expiry removes item 101.
- Casting (Player.castOnSelf, castOnMonster): an outcome roll like melee; magicka spent is 3x, 1.5x, 1x, 1x the cost for outcomes 0, 1, 2, 3; outcome 3 doubles the effect; outcomes 2 and 3 give skill experience. The effect switch has no miss gate, so effects apply even on outcome 0. UNCERTAIN, verify.
- Self: `diff = skillValue - json.g`; `atk = clamp(bonus + 5*diff)`; `def = clamp(json.j - 5*diff)`. Offensive: `diff = min(skillValue - mon[10], mon[2])`; `def = clamp(mon[9] - 5*diff)`.
- UNCERTAIN field mapping. Loader order gives json h = skill required, e = magicka cost, f, d = school, j, g. The values suggest f is the duration (30, 60, -1, -2) and j the self-cast defence chance. But the decompiled self cast appears to spend f as magicka (negative f would add magicka) and to set durations from j. This looks like swapped local names. Keep cost = e, duration = f until verified.
- Damage: `floor(max((25 + skillValue(4))*mult - mon[8], 4) * mon[14] / 100)`. Heal Wound: `mult * (6 + skillValue(10))`.
- Absorb, Dead to Dust, Paralyze and spells 18-20 appear not to persist the target, and nothing reads the paralyze mark. UNCERTAIN whether they work at all in the original.
- Ailments, in order: 1 Frost Limbs (3x fatigue cost); 2 Snow Mirage (spawns 3); 3 Blind (no floor, minimap or compass); 4 Troll Thirst (red sky, lose `2*maxHP/100` per second, kill heals 30%); 5 Glacier Curse (each second magicka += max/10; on reaching max, magicka = 0 and HP -= max magicka/10); 6 Grievous Harm; 7 Terrified (no effect found, UNCERTAIN); 8 Winter Worn (poor rest). Ailments 4, 5 and 7 never expire by timer (the expiry code re-sets the bit).

## 12. Visible objects (Player.tickVisibleObjects, refreshVisibleObjects, placeVisibleObject; Dungeon.sampleCorridorView)

13 slots as (lateral, depth): 0(-1,1) 1(0,1) 2(1,1) 3(-2,2) 4(-1,2) 5(0,2) 6(1,2) 7(2,2) 8(-2,3) 9(-1,3) 10(0,3) 11(1,3) 12(2,3).

- Objects appear only in slots 1, 4-6 and 8-12.
- One object per slot, priority monster, chest, bag, NPC. Monsters do not occlude. Rebuilt every tick.
- Wall tiles may come from neighbouring levels; object lists come only from the current level.
- Occlusion, applied in slot order; a blocked or already occluded source hides its targets: 0 -> 4,8,9; 1 -> all others; 2 -> 6,11,12; 3 -> 8; 4 -> 8,9; 5 -> 9,10,11,4,6; 6 -> 11,12; 7 -> 12; 9 -> 8; 10 -> 9,11; 11 -> 12.

### 12.1 Screen and draw order (GameCanvas paint)

Screen 176x208 (UNCERTAIN: inferred from coordinates and port notes). Order: black clear, floor, walls, far slots 8-12, mid slots 4-6, near slot 1, NPC portrait, status bars, panel and icons, popup, action flashes, compass and minimap. `panel.png` (176x52) sits at (0,156) over the bottom of the view.

### 12.2 Coordinates

| Object | Near (slot 1) | Mid (slots 4,5,6) | Far (slots 8..12) |
|---|---|---|---|
| chest | (60,110) chestnearclosed 55x47 | x 14,68,125 y 97, chestmidclosed 27x23 | x 10,46,84,120,156 y 87, chestfarclosed 13x11 |
| bag | (60,124) baglarge 30x25 | x 14,73,142 y 105, bagmid 15x13 | same x and y as far chest, bagsmall 7x6 |
| monster | layered (below) | x 10,62,112 y 38 | x 10,44,79,112,146 y 44 |

Mid and far monster images are drawn whole:

| Monster types | mid | far |
|---|---|---|
| 1-5 | ban_male_mid | ban_male_far |
| 6-10 | ban_fem_mid | ban_fem_far |
| 11-25 | trollmid | trollfar |
| 26-40 | ice_mid | ice_far |
| 41-42 | wardenmid | wardenfar |

Near monsters use layered tables that match `drawLayeredMonster` in `src/monsterSprites.js`: types 1-5 row 0, 6-10 row 1, 11-25 row 3 (troll, base 37,50), 26-40 row 2 (ice, base 40,50), 41 and 42 `wardenbody` frame 0 and 1 at (33,48).

NPC portraits are built from the same layered parts. NPC id -> (type code, override for the head frame): 0->(1,2), 1->(4,1), 2->(7,0), 3->(6,2), 4->(8,1), 5->(9,0), 6->(10,2), 7->(2,0), 8->(3,2). At distance, NPCs 0, 1, 7, 8 use the male images and 5, 6 also male at far range; the others use female. UNCERTAIN exact male/female assignment: verify against `GameCanvas` before coding.

NPC ids: 0-4 are hub peddlers and Eustacia at (12,12), (6,11), (7,7), (12,8), (12,6) (Shop.SHOP_X/Y). Ids 5-8 are the champions on levels 3, 12, 21, 30, at a room centre chosen at generation time (DungeonGenerator).

## 13. HUD and popups

- Bars: yellow frame 40x7 at x 5, y 130, 138, 146; fill at x 6, y+1, height 5, width `value*38/max`. HP red, magicka green, fatigue blue (only fatigue is clamped).
- Command icons: `icons.png`, nine 30x24 frames; drawn at y 164, x 13, 53, 93, 133; key digits at y 190, x 25, 65, 105, 145, white with a 1 px black shadow. Icons: 0 attack, 1 cast, 2 cycle, 3 options, 4 interact, 5 camp, 6 monster hit, 7 self spell, 8 spell hit.

| Context | Digits | Icons |
|---|---|---|
| 0 | 3 5 7 0 | 1 2 3 5 |
| 1 | 1 3 5 7 | 0 1 2 3 |
| 2 | 3 5 7 9 | 1 2 3 4 |

- One-frame flashes: monster hit at (40+R(30), 50+R(20)), only when HP fell; spell hit (40+R(30), 50+R(22)); self spell (50+R(2), 80+R(2)).
- Popup: rounded box at (96,118) 75x35, corner 5, colour #C79967, black small text on lines y 122 and 134 at x 100, wrapped to 69 px, two lines, shown just over 3000 ms.
- Priority: a new message is accepted if its priority is above the current one or negative (then stored as 10). Negative: found item, several items, inventory full, no spells, spell name. 3: not enough magicka, enemy arrived. 2: creature attacks. 1: cannot camp, rest disturbed or complete, creature dead, monster name, "Chest", NPC name, level name, no monster here. The monster name reappears whenever the popup expires while facing it.
- Interact (GameCanvas.processInteract): an NPC opens dialogue; a chest goes into the pack (24 slots) with the item-name popup and is removed, or turns into a floor bag with "Inventory full!".
- Minimap (refreshMinimap, paintMinimapGrid): rotated so facing is up; small 7x7 cells of 3 px at (10,20) clipped to 23x23, compass letter at (16,10); large 17x17 cells of 5 px at (15,25), letter at (58,10); white frame. Wall black, floor white, seen monster red, chest, bag and NPC blue, camp square #CC00FF, player green in the centre.

## Gaps in our code

Current layout: game flow is in `src/play.js` and `src/screens/`. Combat is a turn-based DOM screen (`src/screens/encounters.js`). `src/main.js` only boots. CLAUDE.md is out of date on this.

### Proposed module design

Pure ES modules under `src/sim/`, with no DOM, storage, timers or `Math.random`:

| Module | Contents |
|---|---|
| `sim/rng.js` | injected `roll(n)` returning 1..n (wrap `javaRandom.js`) |
| `sim/world.js` | tile bits, walkability, neighbour levels, corridor sampling |
| `sim/state.js` | one serialisable state: player, levels, monsters, timers, popup, camp and death state |
| `sim/combat.js` | outcome roll, both attack directions, casting |
| `sim/movement.js`, `sim/monsterAI.js`, `sim/camp.js`, `sim/visibility.js`, `sim/messages.js` | sections 3, 7, 9-10, 12, 13 |
| `sim/step.js` | `step(state, requests, elapsedMs, rng) -> events` in the order of section 1 |

Time enters only as `elapsedMs`; the state keeps its own `now`. A small browser driver calls `step` every 250 ms, a renderer draws from state, and events drive sound, saves and menus. Pausing means not calling `step`. `node --test` drives ticks with a scripted RNG.

### Changes, in dependency order

| # | Size | Change | Files |
|---|---|---|---|
| 1 | M | Seeded state model and bit-flag tile grid (chests walkable, bags, seen flag, neighbour levels); replace the current 0/4/5/6/7/8 cell codes | new `sim/state.js`, `sim/world.js`; `dungeonGenReal.js`, `play.js` |
| 2 | S | `step` loop, per-second accumulator, popup queue with priorities | new `sim/step.js`, `sim/messages.js` |
| 3 | M | Melee fixes: player diff from `weaponDamage - mon[7]` rather than skill rank; Doom Hammer, Increase Harm, Shield, Sanctuary, Increase Armor, StarFrost; hit fatigue cost; Grievous Harm; ailment infliction; weapon-skill gain when attacked; drop the forced minimum of 1 damage (keep difficulty as an optional extra) | `combat.js`, `items.js` |
| 4 | M | Level-up with attribute flags and 3/2/1 choice instead of flat bonus and full heal | `skillProgression.js`, new screen |
| 5 | M | Durations per second, not per move; spell miss handling and field mapping after verification; 500 ms cooldown; remove paralyze turn skipping once verified | `spellEffects.js`, `spells.js`, `play.js` |
| 6 | M | Movement: strafe, fatigue cost and block at 0, regeneration, border crossing, bag pickup, camp-warp mark | `sim/movement.js`; `firstPersonView.js` |
| 7 | M | Monster AI and attack timing | `sim/monsterAI.js` |
| 8 | L | Fight inside the first-person view; remove the combat and chest screens; context keys | `firstPersonView.js`, `screens/encounters.js`, `play.js` |
| 9 | M | Camping, disturbance, rest; death without save wipe or level regeneration (we currently set the dungeon to null and clear progress); ambush waves | `sim/camp.js`, `screens/encounters.js`, `quest.js`, `screens/npcs.js` |
| 10 | M | 13-slot visibility and occlusion; near, mid, far monsters, chests, bags at the coordinates above; NPC portraits instead of the generic sprite | `sim/visibility.js`, `firstPersonView.js`, `monsterSprites.js` |
| 11 | M | HUD: panel at y 156, bars, command icons and digits, flashes, popup box, two-size minimap showing only seen monsters | `firstPersonView.js` |
| 12 | S | Save schema bump with migration for the new state | `save.js` |

Not checked in this pass (UNCERTAIN): the full current behaviour of `src/dungeonView.js`, `src/screens/options.js`, `src/screens/npcs.js` and `src/quest.js`.
