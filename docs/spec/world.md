# World behaviour specification

Described from the decompiled reference classes (cited as `File.method`). Behaviour only, in our own words.
UNCERTAIN marks anything not confirmed. Nothing here was checked against the running game.

Directions: 1=N, 2=E, 3=S, 4=W. y grows southward. Grids are addressed (x, y).

## 1. Levels and links

37 levels. Level 1 is the camp "Dawnstar" (19x19, hand carved). Levels 2..37 are 35x35 generated dungeons.
(`Dungeon` constructors, `DungeonGenerator` constructor)

`geomin.json` row (index = level - 1): `[north, east, south, west, openingA, openingB]`. The first four are
neighbour level ids (-1 none). The last two are direction codes saying which edges of this level get an
opening corridor (-1 none). (`Dungeon` constructors, `Dungeon.tileAt`)

Topology: four separate linear chains of 9 levels hanging off the camp.

| Camp exit | Chain (in order) | Champion level |
|---|---|---|
| North | 2..10 | 3 |
| East | 11..19 | 12 |
| South | 20..28 | 21 |
| West | 29..37 | 30 |

The table also lists links 2-30, 3-11, 12-20 and 21-29 between chains. Neither side has an opening for
them, and generation can never carve to that edge, so they cannot be walked. (Checked by simulating
section 4 over all levels: the only edge floor tiles are the declared openings.)

Names (`Dungeon.NAMES`): level 1 "Dawnstar", then groups of three, "X", "X 2", "X 3", with X in order:
North Creek, Ice Spike, Blind Fjord, Slipneck Fjord, Troll Pace, Ice Tribe Haven, Dawnstar Run,
Massacre Caves, Frostheim, Glacier Run, Troll Hole, Ice Council. So chain 1 is levels 2..10, and so on.

## 2. Tile flags

| Bit | Meaning | Player may enter | Monster may enter |
|---|---|---|---|
| 1 | wall | no | no |
| 2 | monster | no | no |
| 4 | dropped item bag | yes | yes |
| 8 | camp portal | yes (teleports) | no |
| 16 | chest | yes | yes |
| 32 | NPC | no | no |
| 64 | gate (view only, never stored) | n/a | n/a |

(`Player.isWalkable`, `Dungeon.isWalkable`, `Dungeon.tileAt`)

## 3. Movement, borders, teleports

### 3.1 Stepping (`Player.computeMoveTarget`, `commitMove`, `move`)

- Forward and back keep facing. Turns cost nothing.
- Strafe = turn, step forward, turn back. If the step teleports, the turn back is skipped.
- A real step costs 1 fatigue (3 with the Frost Limbs ailment). Fatigue 0 or less blocks all input moves,
  turns included.

### 3.2 Crossing a level border

```
if target x < 0 / x >= width / y < 0 / y >= height:
    next = neighbour W / E / N / S
    the crossed axis wraps to the opposite edge of next
    if camp is either side: other axis += (next.size - this.size) / 2     # +8 leaving camp, -8 entering
```

Facing is kept. Examples: camp (9,0) north -> level 2 (17,34). Camp (18,9) east -> level 11 (0,17).
Camp (9,18) south -> level 20 (17,0). Camp (0,9) west -> level 29 (34,17).
Between two dungeons the other axis is unchanged (openings are at row or column 17).

On a level change the level name is shown as a popup (`GameCanvas.commitMove`). A roaming type-41
monster left on the old level is deleted (`Player.computeMoveTarget`).
The monster ahead can be attacked across a border (`Player.nearestAttackableMonster` uses the target level).
Monsters themselves never cross borders, and their per-tick scan covers only the current level
(`Dungeon.tickNearbyMonsters`, `Monster.move`).

### 3.3 Camp portal (bit 8) and camp mark

Stepping forward or back (or strafing) onto a bit-8 tile: remember (level, x, y, facing) of that tile,
then move to camp (13,6) facing W. (`Player.commitMove`, `markCampAndReturnToTown`)
These are NOT stairs or exits. Each non-champion dungeon has one (section 4.4).

| Arrival | Position | Source |
|---|---|---|
| New character; after the traitor reveal | camp (9,9) N | `Player.resetToHubPosition(false)`, `ESGame` |
| Death respawn, portal, Warp Rune, champion "Warp" | camp (13,6) W (faces Eustacia) | `resetToHubPosition(true)` |

- Warp Rune (item 87): in camp with a mark -> return to the mark; otherwise set mark here and go to camp.
  (`Player.useItem`, `warpToCampMark`)
- Eustacia "Warp": "Your last location" (return to mark, or a refusal line if none), plus each champion
  already met. A champion choice puts you one tile south of that champion, facing N.
  (`ESGame.newWarpWhere`, `ESGame` action handler for screen 29, `Shop.dialogue` action 11)
- Champion "Warp": go to camp WITHOUT changing the mark. (`ESGame`, screen 69)
- Death keeps the mark. (`Player.resetState(true)`)

### 3.4 What the view sees across borders (`Dungeon.sampleCorridorView`, `tileAt`, `GameCanvas.tileAt`)

Sampled area, relative to facing: depth 0 lateral -1..1; depth 1 -2..2; depth 2 -3..3; depths 3 and 4 -4..4.

Tile lookup for coordinates outside the level:

```
handle one axis only, tested in order x<0, x>=width, y<0, y>=height
no neighbour that way -> wall
translate into the neighbour (same rules as 3.2, including the camp offset)
still outside the neighbour -> wall        # so diagonal corners are walls
if camp is either side, and the neighbour tile is exactly plain floor,
   and it is the SECOND row/column past the border -> return 64 (gate)
else return the neighbour's stored flags
```

So the gate is purely visual, appears only between camp and the four first levels, and does not block.
The corridor renderer tests wall first, then gate, along the same probe table as walls. A gate draws
`gate.png` at y=8 using the wall strip offsets; the image is 90 px wide, so only front-face strips show
anything (`GameCanvas.paintCorridorWalls`, `drawWallSegment`).
Wall and floor textures follow the level the player is ON: brick in camp, ice elsewhere.
Monsters, chests, bags and NPCs of the neighbour level are not drawn in 3D (`Player.tickVisibleObjects`).

Minimap (`sampleSquareView`, `paintMinimapGrid`): 7x7 (3 px) or 17x17 (5 px), rotated to facing, uses the same
cross-border lookup. Black wall, white floor, green player, blue for bag/chest/NPC, purple portal,
red only for monsters already seen. Neighbour-level monsters do not show.

## 4. Dungeon generation (levels 2..37)

Generate all 36 levels in ascending order. Each level has its own `java.util.Random(level * 8000)`.
(`DungeonGenerator.populateLevel`)

Draw notation, n = next signed 32-bit int: `M(d) = |n % d|`; `R(d) = 1 + M(d)`.
(`ESGame.lingoRandomInt`, `Util.randomInt`)

### 4.1 Openings (no draws)

All wall. For openingA then openingB, if 1..4, carve and register an endpoint:

| Dir | Carved | Endpoint |
|---|---|---|
| N | x=17, y=0..4 | (17,4) |
| E | x=30..34, y=17 | (30,17) |
| S | x=17, y=30..34 | (17,30) |
| W | x=0..4, y=17 | (4,17) |

These are carved BEFORE rooms, so they cause room rejections near the edges.

### 4.2 Rooms (6 draws per attempt)

```
until 15 rooms accepted (no attempt cap):
  w = 2+M(4); h = 2+M(4)
  x0 = 3+M(29-(w-1)); y0 = 3+M(29-(h-1))
  door = (x0+M(w), y0+M(h))
  reject if any tile of the rect grown by 1 (clamped 0..34) is plain floor
  carve; append to room list; register door as connection point
  then, if this is the 2nd or later room, no special tile yet, w>=3, h>=3,
    and centre (x0 + w div 2, y0 + h div 2) != door:
       champion levels 3/12/21/30: centre |= 32, champion stands here
       otherwise: centre |= 8 (camp portal)
```

(The room-shape draws take the absolute value before the modulo; it differs from M only for the minimum int.)
Carving never overwrites a tile equal to 8 or 32.

### 4.3 Connections (1 draw per corridor)

```
points = openings, then doors in acceptance order
for i in points: target = nearest LATER point by squared distance (first wins ties); skip if none
  if M(2)==0: horizontal at a.y from a.x to b.x, then vertical at b.x
  else:       vertical at a.x from a.y to b.y, then horizontal at b.y
```

### 4.4 Champion positions (computed by simulating this section; verify in an emulator)

| Level | Champion | Position | Which room got it |
|---|---|---|---|
| 3 | Alhavara | (24,19) | 3rd |
| 12 | Beatrice | (17,23) | 3rd |
| 21 | Chung | (26,15) | 2nd |
| 30 | Delacroix | (16,6) | 5th |

(Mapping of names to levels: `Shop.NAMES` 5..8 with `DungeonGenerator`.)
Portal tiles per level: 2(17,24) 4(18,20) 5(17,27) 6(15,18) 7(8,13) 8(7,6) 9(29,23) 10(9,18) 11(19,21)
13(9,23) 14(15,18) 15(28,5) 16(22,18) 17(20,22) 18(18,29) 19(25,25) 20(27,29) 22(24,24) 23(21,11)
24(21,29) 25(6,22) 26(9,20) 27(6,22) 28(24,7) 29(5,28) 31(14,13) 32(19,14) 33(26,22) 34(30,24)
35(10,13) 36(28,8) 37(6,24).
In the simulation every opening is reachable on every level and the champion never cuts off floor.

Level 2 test vector: 27 room attempts; 236 draws in total; 246 floor tiles; first rooms
(x0,y0,x1,y1,doorX,doorY) (7,10,9,11,7,10), (15,23,19,25,19,24); first monsters type 2 at (7,10), type 1 at
(19,24); chests (15,19) item 55, (28,15) item 89, (30,26) item 87, (17,24) item 37, (5,25) item 17.
Level 21 has chests with scroll (86) carrying spell 23 at (13,23) and spell 7 at (16,16).

### 4.5 Monsters (1 draw per room, room order)

One monster on every room's door: 15 per level, no start room, no exemptions.

```
roll = R(10); bucket = roll<=4 ? 0 : roll<=7 ? 1 : roll<=9 ? 2 : 3
type = MONSTER_TABLE[tier-1][bucket];  hp = typeStats[type][14]
```
(`Monster.spawn`, `Dungeon.MONSTER_TABLE`)

### 4.6 Chests (`DungeonGenerator.populateLevel`, `placeChests`, `Item`)

```
for each of the 15 rooms in order: weight = R(1000)
take the 5 heaviest (stable: equal weights keep room order)
for k = 0..4, on room k of that list:
  if k==0: item = first_gift_id(sub) + M(count(sub)),  sub = GIFT_SUBTYPE[tier-1]
  else:    item = rollLoot(tier, 2 rolls)
  x = x0+M(w); y = y0+M(h)          # no effective re-roll
  lock = M(3); put chest at (x,y); tile |= 16

rollLoot(depth, n):
  r = best of n draws of R(100)
  col = r<=64 ? 0 : r<=75 ? 1 : r<=90 ? 3 : 4
  row = clamp(R(10) + depth - 2, 0, 42)
  item = droppeditems[row][col];  if col==1: item is 86 (scroll), spell id = droppeditems[row][2]
```

`GIFT_SUBTYPE` for tier 1..36: tiers 1-10 = 1; 11,12 = 3; 13,14 = 1; 15 = 3; 16 = 1; 17,18 = 3; 19 = 1;
20-23 = 3; 24 = 5; 25 = 3; 26,27 = 5; 28 = 3; 29-36 = 5.
Gift ids: subtype 1 = 52..64, subtype 3 = 65..76, subtype 5 = 77..85.

Consequences to keep: a chest may sit under a room's monster (common) or on the portal tile (level 2).
The chest's byte 2 is always 0 at creation and the stored lock value (`lock<<6 | tier`) appears unused:
the open routine (`Player.pickUpDroppedItem`) never reports "locked" although the UI has that message.
UNCERTAIN whether a lock check was lost in decompilation.
Opening with a full pack turns the chest into a floor bag on the same tile. Gift items add their subtype
to the gift-point total when actually picked up.

## 5. Difficulty tiers (`Dungeon.initTier`, `DIFFICULTY_TIER_LOOKUP`)

Camp = tier 1. Dungeons:

| Chain | Levels | Tiers in level order |
|---|---|---|
| North | 2..10 | 1,5,9,13,14,15,22,23,24 |
| East | 11..19 | 2,6,10,19,20,21,31,32,33 |
| South | 20..28 | 3,7,11,16,17,18,28,29,30 |
| West | 29..37 | 4,8,12,25,26,27,34,35,36 |

Tier drives monster type, chest contents and drop depth. It is not the level number. The port's
Easy/Normal/Hard setting is unrelated and not original.

`MONSTER_TABLE`, rows for tier 1..36 (bucket 0,1,2,3):
1:1,2,1,3 2:6,7,8,6 3:1,2,3,1 4:6,7,8,7 5:3,4,11,12 6:8,9,11,12 7:3,4,12,13 8:8,9,12,13 9:4,5,12,13
10:9,10,12,13 11:4,5,13,14 12:9,10,13,14 13:12,13,4,5 14:12,13,9,10 15:13,14,15,16 16:14,15,16,17
17:15,16,17,18 18:16,17,18,21 19:17,18,19,26 20:18,19,20,21 21:19,20,26,27 22:21,22,26,27
23:21,22,27,28 24:22,23,27,28 25:22,23,28,29 26:23,24,28,29 27:23,24,29,30 28:24,25,29,30
29:26,27,28,31 30:27,28,31,32 31:28,29,32,33 32:29,30,33,34 33:31,32,34,35 34:32,33,36,37
35:34,35,37,38 36:38,39,40,35
(a 37th row equal to row 36 exists and is never used).

## 6. Camp (`DungeonGenerator.buildHubGrid`, `Shop.SHOP_X/Y`)

```
    0123456789012345678        . floor  # wall  * new-game start  r return point
 0  #########.#########        W weapon (12,12)   H heavy armour (6,11)
 1  #########.#########        L light armour (7,7)   J Jakar's (12,8)
 2  #########.#########        E Eustacia (12,6)
 3  #########.#########
 4  ####...........####        NPC tiles carry bit 32 (solid). No monsters,
 5  ####.##.#.####.####        chests or portals are generated here.
 6  ####....#.##Er.####        The four arms reach the grid edges and lead to
 7  ####.##L#.####.####        levels 2 (N), 11 (E), 20 (S), 29 (W).
 8  ####.###...#J#.####
 9  .........*.........        Champions are NOT in camp.
10  ####.###...###.####
11  ####..H##.####.####
12  ####.####.#.W#.####
13  ####.####.#.##.####
14  ####...........####
15  #########.#########
16  #########.#########
17  #########.#########
18  #########.#########
```

The port's `generateCamp` carving matches exactly.

NPC interaction: face the tile and use the interact key; facing one shows its name (`GameCanvas.refreshNpcInSight`,
`Player.npcInFront`). Champion dialogue and quest rules are outside this file.

## 7. Runtime spawns and persistence

- `Dungeon.trySpawnMonsterNear(x,y,arg)`: tries (x-1,y), (x+1,y), (x,y-1), (x,y+1), (x,y+3); uses the global
  time-seeded Random. For args 41 and 42 that exact monster type spawns. For any other non-negative arg the
  code uses it as the TIER for a random roll, not as a type. This affects the camp siege waves.
  UNCERTAIN (contradicts the reference's own comment).
- `populateRandomMonsters(3)` (one ailment): random positions on the current level.
- Camping in the camp is never interrupted (`GameCanvas`, camp start). Interrupt rules elsewhere: UNCERTAIN here.
- Siege (`GameCanvas.tickPerSecond`): after revealing the traitor, timed spawns at random (1..17, 1..17) on the
  current level; game over if that level holds more than 5 monsters. Two schedules (seconds:value):
  traitor right 3:4 20:16 35:7 38:18 53:12 68:20 70:22 85:24 100:26 115:28 117:30 127:31 132:32;
  wrong 5:4 16:16 28:8 38:20 42:21 55:22 66:23 77:24 88:25 99:26 105:27 115:28 118:29 127:30 132:31;
  both 140:42. Killing type 42 wins.
- Monsters never respawn by themselves. Monsters, chests and bags are saved per level; map tiles are
  regenerated from seeds and the object flags rebuilt (`ESGame.readMasterListRecords`,
  `Dungeon.refreshTileFlags`). Camp monsters are not saved.
- Monsters may not step onto one "opening" tile per level, chosen by priority N, S, W, E among its openings:
  (17,5), (17,30), (5,17), (30,17) (`Monster.isStairwayTile`). Looks like a bug; keep for 1:1.

## 8. The port's extra "dungeon 1"

Level 1 IS the camp. No dungeon with seed 8000 exists. Recommendation: delete it; make the camp's id 1 (not 0);
limit the dungeon browser and random pick to 2..37; migrate any save that is in "dungeon 1" to the camp.

## 9. Divergences in `src/dungeonGenReal.js`

| # | Original | Port |
|---|---|---|
| 1 | Openings carved and registered first | Missing. Changes room rejections, connections, draw stream: every layout differs |
| 2 | No attempt cap | 5000 cap (harmless) |
| 3 | Champion levels mark bit 32 | Always bit 8 |
| 4 | Bit 8 = portal to camp, with return mark | Treated as "exit" to camp, no mark |
| 5 | No start room | Room 0 door made "entrance" |
| 6 | No in-level gate tiles; edges are walked | Gate tiles placed in rooms (`zoneNeighbors`); the chain order itself is correct |
| 7 | 15 monsters, one R(10) draw, tier table | Skips room 0 and gate rooms; uniform pick from a level-scaled pool |
| 8 | 15 weights R(1000), top 5 rooms | Random room indices with retries |
| 9 | Chest draws: item, then x, y, lock | x, y, then item |
| 10 | Gift chest + loot table by tier | Uniform item over the whole list; drops chests that collide |
| 11 | Gift subtype indexed by tier-1 | Indexed by level-1 (and unused for the item) |
| 12 | Chests may share monster/portal tiles; walkable | Single-value grid forbids sharing; chests block |
| 13 | Camp NPCs: 5 only | 4 champions added at (8,8),(10,8),(8,10),(10,10) |
| 14 | Camp links at edges: N2 E11 S20 W29 | Inner gates, N2 S11 W20 E29 (E, S, W wrong) |

`javaRandom.js` matches what is needed; `javaAbsMod(nextInt(), d)` is the correct form of M(d).

## 10. Gaps in our code

Ordered by dependency. Note that `src/` was being refactored while this was written (`main.js` split into
`play.js`, `session.js`, `screens/`).

| # | Change | Files | Size |
|---|---|---|---|
| 1 | Add tier table, monster table, gift-subtype table by tier | new data module or `dungeonGenReal.js` | S |
| 2 | Rewrite generator per section 4; output bit-flag grids plus monster/chest lists; add test vectors | `dungeonGenReal.js`, `test/dungeon.test.js` | M |
| 3 | World model: all levels addressable by id, camp = level 1, flag grid allowing shared tiles, cross-border lookup | new world module, `play.js`, `session.js` | L |
| 4 | Persist monsters, chests, bags and camp mark per level; migrate saves; retire dungeon 1 | `save.js`, `play.js` | M |
| 5 | Edge walking with camp offset, level-name popup, remove gate tiles and `zoneNeighbors`, portal + mark | `firstPersonView.js`, `dungeonView.js`, `play.js`, `dungeonGenReal.js` | M |
| 6 | View and minimap across borders, gate rendering, portal/seen-monster colours, ice/brick by level | `firstPersonView.js`, `dungeonView.js` | M |
| 7 | Champions into levels 3/12/21/30; remove from camp | `dungeonGenReal.js`, `screens/npcs.js`, `quest.js` | S |
| 8 | Arrival points, Warp Rune, Eustacia and champion warps | `play.js`, `screens/npcs.js`, `spellEffects.js`/inventory code | M |
| 9 | Original loot rolls for chests and drops (needs inventory/scroll support) | `items.js`, `screens/encounters.js` | M |
| 10 | Dungeon browser limited to 2..37 with real names, or hidden in "Original" mode | `play.js`, `screens/menus.js` | S |
| 11 | Runtime spawns: spawn-near offsets, siege waves in camp | `play.js`, `quest.js` | M |

Not checked here (UNCERTAIN): monster AI timing and combat, camping interrupts, object sprite placement at
depth, ailment spawn triggers, champion quest logic.
