# Character and items: behaviour specification

Citations are `File.method` in the reconstructed reference source. "Bytecode" means checked with `javap` against the original jar (class `j` = Player, `d` = Monster, `b` = Spell). Everything not marked "bytecode" comes from the reconstruction only; it has been wrong at least once (spell columns), so verify before relying on fine detail. UNCERTAIN marks open points.

Notation: `R(n)` = uniform 1..n. Division is integer. `clampP(x)` = clamp to 10..95.

## 1. Character creation (Player.applyClassTemplate, resetState, grantStartingItems)

Flow (ESGame menu handlers): class list, then "See Class Info" or "Create Character", name entry (max 10 chars; minimum length UNCERTAIN), two intro texts (dialogue[9][3], then [9][4]+[9][5]), game. Race is fixed by class. No gender.

`charin.json` classStats row: `[classIndex, raceIndex, STR, INT, WIL, AGI, SPD, END, PER, LUC, magickaFactor, height, weight, 14 x (rank, cap)]`. Races: 0 Redguard, 1 Nord, 2 Breton, 3 High Elf, 4 Wood Elf, 5 Dark Elf. Each attribute has a base and a bonus slot (bonus is 0); each skill has rank, cap ("skill bonus", used as accuracy base) and XP (0).

Derived: `HPmax=(STR+END)/2`, `MPmax=factor*INT/4`, `FTmax=STR+WIL+AGI+END`. Current = max. Level 1, level XP 0, gold 50. Traitor = R(4)-1.

Skills (index: name, governing attribute): 0 Axe STR, 1 Alteration INT, 2 Blunt STR, 3 Conjuration INT, 4 Destruction WIL, 5 Heavy Armor END, 6 Illusion PER, 7 Light Armor SPD, 8 Long Blade STR, 9 Perception INT, 10 Restoration INT, 11 Security INT, 12 Short Blade SPD, 13 Speechcraft PER.

| Class | Race | HP/MP/FT | Gear ids (equipped) | Starting spells (first is readied) |
|---|---|---|---|---|
| Barbarian | Nord | 45/30/170 | 1, 27 | none |
| Battlemage | Breton | 35/75/150 | 7, 27 | 11, 21 |
| Knight | Redguard | 50/30/170 | 7, 22 | none |
| Nightblade | Wood Elf | 30/50/140 | 17, 27 | 16 |
| Rogue | Nord | 50/30/170 | 12, 22 | none |
| Sorcerer | High Elf | 30/75/140 | 17, 27 | 1, 6, 11 |
| Spellsword | High Elf | 35/62/150 | 12, 22 | 1, 11 |

Starting spell rule (computeStartingSpellMask): skill 1 grants spell 1, 3 grants 6, 4 grants 11, 6 grants 16, 10 grants 21, when that skill's starting rank is above 0.

`skillValue(i, withAttr)` = rank; plus attributeBonus(governing)/3 when withAttr (normally 0); if i = 11 and effect 3 active, plus rank of Alteration; if current fatigue < 7, minus 1; with the StarFrost, plus 4.

## 2. Spells

### 2.1 Data (bytecode: load order)

`spellsin` columns in load order are `h` skill, `e` cost, `f` duration, `d` target (1 self, 2 monster, 3 disarm), `j` self-cast defence base, `g` self-cast difficulty. (The reconstruction's local names in castOnSelf are swapped; bytecode confirms cost = `e`, duration = `f`.)

### 2.2 Casting (GameCanvas.processSpellCast)

- One spell is readied. Options > Spells lists known spells (readied one prefixed "R: "), then an info screen (name, skill, cost, description) with "Ready Spell". A key cycles the readied spell.
- Refuse if cost > current magicka. At least 500 ms between casts. A monster-target spell with no monster in front only shows a message (the cooldown still restarts).

### 2.3 Roll, cost, XP (bytecode: castOnSelf, castOnMonster, rollOutcome)

```
s = skillValue(spell skill, true); b = cap of that skill
self:    diff = s - g;                       atk = clampP(b + 5*diff); def = clampP(j - 5*diff)
monster: diff = min(s - mon[10], mon[2]);    atk = clampP(b + 5*diff); def = clampP(mon[9] - 5*diff)

rollOutcome(atk, def): r1 = R(100), r2 = R(100); hit = r2 <= atk; resist = r1 <= def
  hit and not resist -> 3
  both or neither    -> 2 if r2 >= r1 else 1
  resist only        -> 0
(the exact direction of the r1/r2 tie comparison is UNCERTAIN for player casts; it is symmetric in probability except ties)

magicka spent: outcome 0: 3*cost; 1: 3*cost/2; 2: cost; 3: cost, and mult = 2 (else mult = 1); floor 0
outcome >= 2: 1 XP to the spell's skill
THE EFFECT IS APPLIED FOR EVERY OUTCOME, INCLUDING 0
then: fatigue -= 5 * (3 with Frost Limbs else 1), floor 0
      with Grievous Harm: HP -= max(1, 2*HPmax/100)
```

### 2.4 All 25 spells

Skills: Alt 1, Conj 3, Destr 4, Illu 6, Rest 10. `mdmg(x) = max(x - mon[8], 4) * mon[14] / 100`. "Stored" means the monster is written back to the level table (bytecode: the store call; takeDamage does not store).

| id | name | skill | cost | dur | target | j/g | effect |
|--|--|--|--|--|--|--|--|
|1|Frenzy|Alt|10|30|self|35/3|timer f*mult s; weapon damage +10+Alt|
|2|Shield|Alt|15|30|self|35/4|timer; armor value +10+Alt|
|3|Deft Security|Alt|15|30|self|45/4|timer; Security skill + Alt rank (no gameplay use found)|
|4|Weakness|Alt|18|-2|mon|0/0|sets monster scratch[9]=-2, stored; no reader found (UNCERTAIN: no-op)|
|5|Dragon Combat|Alt|16|30|self|35/9|timer; adds Alt to an "attack power" value that attack() does not use (UNCERTAIN: no-op)|
|6|Daedric Weapon|Conj|6|60|self|25/2|adds item 101 and equips it; timer 60*mult s; nothing if pack full|
|7|Blood Spirit|Conj|10|-2|mon||scratch[1]=10+Conj, not stored (UNCERTAIN: no-op)|
|8|Absorb|Conj|20|-1|mon||v=Conj; monster takes 12+2v (no armor); caster FT+v, HP+v, MP+12, capped; not stored|
|9|Dead to Dust|Conj|14|-1|mon||only monster types 6..8: mdmg(60*mult); not stored|
|10|Righteousness|Conj|15|-2|mon||effect flag -2, scratch[8]=2*mult, not stored (UNCERTAIN: no-op)|
|11|Damage|Destr|8|-1|mon||mdmg((25+Destr)*mult), stored|
|12|Feeble Blade|Destr|12|-2|mon||scratch[4]=min(255,mult*(10+Destr)), stored; no reader found (UNCERTAIN: no-op)|
|13|Harm Armor|Destr|12|-2|mon||scratch[5]=same, stored; player attacks subtract it from monster armor (read as signed byte)|
|14|Doom Hammer|Destr|16|-1|mon||immediate melee attack with weapon damage 5+Destr, then flag cleared|
|15|Drain|Destr|18|-2|mon||scratch[2]=1, stored; no reader found (UNCERTAIN: no-op)|
|16|Paralyze|Illu|12|-3|mon||v=10-mon[10]; if v>0 player timer[16]=v*mult, scratch[6]=1 not stored (UNCERTAIN: no-op)|
|17|Sanctuary|Illu|12|-2|self|0/0|self-cast has no case for it: does nothing (bytecode). The unreachable monster branch would set armor +10+Illu|
|18|Blind|Illu|12|-2|mon||scratch[0]=3*mult, not stored (UNCERTAIN: no-op)|
|19|Fear|Illu|12|-2|mon||scratch[3]=clamp(mult*(60-5*mon[10]),0,100), not stored (UNCERTAIN: no-op)|
|20|Death Howl|Illu|10|-1|mon||mdmg((80-5*mon[10])*mult); not stored|
|21|Heal Wound|Rest|12|-1|self|40/2|HP += mult*(6+Restoration rank without attribute bonus), capped|
|22|Disarm Trap|Rest|10|-2|3|0/0|does nothing|
|23|Raise Attribute|Rest|12|-2|self|35/4|flag -2 (active only once in combat): effective STR/WIL/SPD slots +Restoration, capped (exact slots UNCERTAIN)|
|24|Camp Magicka|Rest|8|-1|self|40/5|flag -4, which never tests active: does nothing|
|25|Remove Ailment|Rest|14|-1|self|45/5|cure one random ailment, mult times|

Persistence of unstored monster damage (8, 9, 20): the target object is rebuilt from the level table after each tick's actions, before death is checked (GameCanvas.dispatchTickActions, refreshTargetMonster; bytecode confirms a new object is deserialised each time). So that damage appears to be lost while the caster's costs and restores apply. UNCERTAIN: call order not traced in bytecode; test in KEmulator.

### 2.5 Learning (Player.canLearnSpell, learnSpellFromScroll)

Item 86 is a scroll; its per-instance byte is the spell id. "Learn" requires: spell unknown and the raw rank of its skill above 0. Consumes the scroll.

## 3. Ailments and timed effects

Positive timers count down once per real second (GameCanvas.tickPerSecond), not per move. -1 = until cleared; -2 = active only once combat has started (the flag is set by the first attack and reset only on death/new game). When the Daedric timer ends, the equipped item 101 is removed; the previous weapon is not re-equipped.

| id | ailment | effect |
|--|--|--|
|1|Frost Limbs|fatigue costs x3|
|2|Snow Mirage|spawns 3 monsters when inflicted|
|3|Blind|no walls/floor, minimap, compass|
|4|Troll Thirst|each second HP -= 2*HPmax/100; a kill heals 30% of HPmax (bytecode timer set 30000; red ceiling)|
|5|Glacier Curse|each second MP += MPmax/10; on reaching max, MP = 0 and HP -= MPmax/10|
|6|Grievous Harm|after each hit landed (UNCERTAIN which side) and each cast (bytecode): HP -= max(1, 2*HPmax/100)|
|7|Terrified|no effect found (UNCERTAIN)|
|8|Winter Worn|rest gains x3/4|

Infliction (bytecode, Monster attack): only on a monster outcome 3, then R(100) <= 30, ailment = mon[11], sets bit ailment-1. Ailments never expire by themselves.

Cures: item 88 or spell 25 (one at random), Eustacia "Cure" (all, free), resting (25% each, except 4 and 5), death (all).

### 3.1 Monster attack on the player (bytecode)

800 ms windup, then:
```
diff = min(armorSkillValue - mon[4], mon[2])        armor skill: heavy if cuirass cat 5, light if 6, value 0 if none
hitChance = clampP(mon[3] - 5*diff); dodge = clampP(evasion + 5*diff)   evasion = armor skill cap, else 20
outcome as in 2.3 (0 = only the dodge roll succeeds)
if outcome != 0: armor = armorValue (x2 if outcome 1); HP -= max(mon[5]-armor, 4)*HPmax/100
  if the dodge roll succeeded: 1 XP to the current WEAPON skill
```
No critical multiplier. Armor skills gain no combat XP.

### 3.2 Fatigue and rest (Player.rest, GameCanvas.enterCampState)

- Forward/back step costs 1, a swing that lands costs 7, a cast 5 (all x3 with Frost Limbs). Turns are free. At fatigue 0 the player cannot move or turn.
- Idle ticks regenerate `elapsedMs*END/2000` fatigue. No passive HP/MP regen.
- Camp is refused while a monster is attacking. Outcomes: safe (level 1 or Camp Ward): full rest after 5 s. Otherwise, after 2.5 s R(10)=1 interrupts (partial rest, a monster appears); else full rest at 5 s. Above level 3 with the type-41 encounter unresolved, R(10)=1 spawns type 41.
- rest(full): restore missing HP/MP/FT (x2/3 if interrupted, x3/4 if Winter Worn); clear the +harm, +armor and safe-camp buffs; R(100) <= 10 removes a Camp Ward; roll ailment cures.

## 4. Advancement (Player.gainSkillExp, levelUp; ESGame level-up screens)

```
xp += amount
while xp > 10: xp -= 10; rank += 1; flag(governing attribute); levelXp += 1     (no rank cap)
if levelXp >= 10: level += 1; levelUpPending
```
(The reconstruction increments level on every XP gain while levelXp >= 10 until consumed; UNCERTAIN.)

Level up: three forced choices among flagged attributes, +3 then +2 then +1, repeats allowed. Recompute maxima only (no heal). Then clear flags, levelXp -= 10, and reset champion state (first visit, aid rewards, quest states, interaction counts).

Skills screen lists only ranks above 0; detail shows rank and XP x/10. Status screen: name, class, level (levelXp/10), HP/MP/FT, ailments, gift points, 8 attributes.

## 5. Inventory (Player, GameCanvas, ESGame item menus)

- 24 slots. Each entry: item id, equipped flag, instance id and one instance byte (scroll spell / charge).
- Item menu: Drop; Equip/Unequip; Learn; Use, each only when applicable.
- Equipment slots: weapon, armor, boots, gloves, helm, shield. Equipping replaces the occupant. Only starting gear and the Daedric Weapon auto-equip; purchases and loot do not.
- Drop puts a bag on the current tile (item 101 just vanishes). Equipped items are unequipped first. Anything else can be dropped.
- Stepping forward/back onto a bag picks up everything that fits; the rest stays. "found X" / "found several items".
- Categories (itemsin typeGroup): 1 axe, 2 blunt, 3 long blade, 4 short blade, 5 heavy cuirass, 6 light armor, 7 boots, 8 gloves, 9 helm, 10 shield, 11 gift, 12 scroll, 13 usable, 14 StarFrost, 15 Daedric.
- JSON fields: `tier` = weapon/armor value (or gift bitfield), `value` = buy price, `statBonus` = sell price, `effect` = equip slot.
- Weapon damage = item `tier`; unarmed 0; Daedric 20+Conj; +25 with harm buff; +10+Alt with Frenzy. Weapon skill: cat 1 Axe, 2 Blunt, 3 Long, else Short. Daedric uses the best of the four.
- Armor value = (4*cuirass + 2*boots + 2*gloves + 1*helm + 1*shield values)/10; +10+Alt with Shield; +15 with armor buff.
- Player melee: `diff = min(weaponDamage - mon[7], mon[2])`, accuracy = weapon skill cap (20 unarmed), defence mon[6]; dmg = weaponDamage, armor mon[8] (x2 on outcome 1), dmg x2 on 3; `max(dmg-armor,4)*mon[14]/100`; 1 XP on outcome >= 2.
- The instance byte is shown added to the value in tooltips but not used in either formula.

### 5.1 Usable items (Player.useItem); consumed unless stated

| id | item | effect |
|--|--|--|
|87|Warp Rune|in camp with a saved mark: return to it; otherwise save the mark and go to camp (13,6) facing west|
|88|Ailment Ointment|cure one random ailment|
|89|Healing Balm|HP = max|
|90|Magicka Potion|MP = max|
|91|Stamina Potion|FT += 3*MPmax (trimmed at next regen)|
|92|Experience Rune|levelXp += 1 (level-up is checked at the next skill XP)|
|93|Recovery Potion|HP and MP = max|
|94|Blizzard Rune|+25 weapon damage until rest|
|95|Guardian Rune|+15 armor until rest|
|96|Camp Ward|safe camping; not consumed on use (10% per rest)|
|97/98/99|Winter's Chill/Fury, Eternal Ice|kill the facing monster if mon[4] <= T and mon[10] <= T, T = 13/22/29; consumed either way|

### 5.2 Gifts

Category 11: ids 52-64 (1 point), 65-76 (3), 77-85 (5); subType = points. Points are added when the item is picked up from a chest (only if it fits) or from a monster/chest bag, not from a player-dropped bag. Each champion's affinity is 2 bits of the unsigned `tier` byte: champion 5 bits 6-7, 6 bits 4-5, 7 bits 2-3, 8 bits 0-1 (Shop.questFlagsFor). Gifts cannot be sold.

Point thresholds give an advancement level: <17 0, <29 1, <38 2, <49 3, <62 4, else 5 (ESGame.getGameAdvancementLevel).

### 5.3 StarFrost (item 100)

Granted on a correct traitor accusation: all skillValue +4; if the pack is full it replaces a Warp Rune, else the cheapest unequipped sellable item.

## 6. Loot, chests, monster selection

### 6.1 Loot (Item.rollLoot(tier, n))

```
p = max of max(n,1) rolls of R(100)
col = 0 if p<=64, 1 if p<=75, 3 if p<=90, else 4
row = clamp(R(10) + tier - 2, 0, rows-1)
item = droppeditemsin[row][col]; if col == 1, instance byte = droppeditemsin[row][2] (spell id)
```
Table: 43 rows x 5 columns in `droppeditemsin.json`; column 1 is always 86 (scroll).

### 6.2 Monster drops (bytecode: onDeath)

`R(100) <= mon[15]` drops one rollLoot(levelTier, mon[16]) item into a bag. Type 42: victory, no drop. Type 41: marks the encounter resolved. No gold.

### 6.3 Chests (DungeonGenerator.placeChests; Player.pickUpDroppedItem)

5 per level, in the 5 rooms with the highest random weight. The first holds a random gift of subtype G[tier], G = `1,1,1,1,1,1,1,1,1,1,3,3,1,1,3,1,3,3,1,3,3,3,3,5,3,5,5,3,5,5,5,5,5,5,5,5` for tiers 1..36; the others rollLoot(tier, 2). Opening takes one item into the pack; if full it becomes a floor bag. No gold, traps or locks.

### 6.4 Monster selection (Dungeon.MONSTER_TABLE, DIFFICULTY_TIER_LOOKUP; bytecode: Monster spawn)

Levels 2..37 have tiers `1,5,9,13,14,15,22,23,24, 2,6,10,19,20,21,31,32,33, 3,7,11,16,17,18,28,29,30, 4,8,12,25,26,27,34,35,36`; level 1 is tier 1.
Pick: R(10) <= 4 column 0, <= 7 column 1, <= 9 column 2, else 3 (40/30/20/10%); type = table[tier][column] (tier clamped 1..37). A non-negative forced type bypasses the table.

Table, tiers 1..37, four types each:
1[1,2,1,3] 2[6,7,8,6] 3[1,2,3,1] 4[6,7,8,7] 5[3,4,11,12] 6[8,9,11,12] 7[3,4,12,13] 8[8,9,12,13] 9[4,5,12,13] 10[9,10,12,13] 11[4,5,13,14] 12[9,10,13,14] 13[12,13,4,5] 14[12,13,9,10] 15[13,14,15,16] 16[14,15,16,17] 17[15,16,17,18] 18[16,17,18,21] 19[17,18,19,26] 20[18,19,20,21] 21[19,20,26,27] 22[21,22,26,27] 23[21,22,27,28] 24[22,23,27,28] 25[22,23,28,29] 26[23,24,28,29] 27[23,24,29,30] 28[24,25,29,30] 29[26,27,28,31] 30[27,28,31,32] 31[28,29,32,33] 32[29,30,33,34] 33[31,32,34,35] 34[32,33,36,37] 35[34,35,37,38] 36[38,39,40,35] 37[38,39,40,35]

Generation puts one monster in each of 15 rooms; HP = mon[14]. Quirk: ambush calls that pass type numbers (for example 4, 16) feed them in as tiers (UNCERTAIN).

## 7. Buying, selling, champions, death

Peddler stock (Shop): weapons {1,2,3,4,5,7,8,9,10,12,13,14,15,17,18,19,20}; heavy gear {22-25,32-35,47-50}; light gear {27-30,37-40,42-45}; Jakar {87,88,89,90,91,93,94,95,96}. Infinite stock.
- Buy: price > gold gives the refusal line; pack full refuses without charge.
- Sell: at item `statBonus`; equipped items are prefixed "E:" and need confirmation; gifts refused.
- Eustacia: Rumors, Cure (all ailments, free), Warp (saved location or visited champions), Recovery (HP and MP only).
- Champion training costs 1 aid point (UNCERTAIN, not fully read). Teachable: champion 5 {7,8,10}, 6 {1,3,4}, 7 {0,2,5}, 8 {6,12,13}.
- Gold comes only from selling (no other source found).

Death: HP 0, "You're Dead!" for 5 s; restore current values; remove every non-equipped item, gifts included (UNCERTAIN: our code and UESP say gifts survive); clear StarFrost, ailments, effects, buffs; place at camp (13,6) west. Gold, levels, skills and the warp mark persist. Monsters are not regenerated.

## Gaps in our code

Listed differences come from reading `src/`; views were only grepped. Ordered by dependency.

1. (M) `src/save.js`: per-instance inventory entries (id, equipped flag, spell/charge byte), 24-slot cap; persist known spells, readied spell, ailments, effects, buffs, attribute values, level-up flags, gift points, warp mark. Migrate old saves.
2. (S) `src/items.js`: category/slot/skill helpers, gift affinity decode, instance data.
3. (S) `src/main.js`: gold 100 vs 50 is a documented user choice (confirm it stays); re-check name minimum length (ours 3).
4. (L) `src/main.js`: inventory actions (equip, unequip, drop, learn, use, detail text), pack-full handling, no auto-equip on purchase or loot, sell flow.
5. (M) `src/main.js`, `src/firstPersonView.js`: dropped bags, auto-pickup, monster drops; remove chest gold.
6. (M) `src/dungeonGenReal.js`: use the monster table and tier lookup; 5 chests in top-weighted rooms with the first-chest gift by tier; rollLoot with scroll spell ids (ours picks uniformly from all items, including 100/101); match the original `R(n)` sequence.
7. (M) `src/spellEffects.js`: real-second timers, -1/-2/-4 states, remove item 101 on expiry.
8. (L) `src/spells.js`, `src/main.js`: apply effects on every outcome (ours fizzles on 0); all 25 spells; ready/cycle UI with 500 ms cooldown; fatigue x3 and Grievous Harm; use skillValue (fatigue penalty, StarFrost); Daedric only if the pack has room; drop the invented Paralyze effect.
9. (M) `src/combat.js`: player diff must use weapon damage - mon[7] (ours uses attack skill); fatigue 7 on a hit; Shield/buffs in armor; Daedric best skill; weapon XP when dodging succeeds; ailment infliction. Difficulty multiplier is our addition.
10. (M) `src/main.js`, views: ailment effects, step fatigue and idle regen.
11. (M) `src/main.js`: camp/rest with interruptions.
12. (M) `src/skillProgression.js`, `src/main.js`: attribute flags and the +3/+2/+1 choice; no full heal (ours gives flat +2 HP, +1 MP); champion reset; status screen reads live attributes; skills screen hides rank 0.
13. (S) `src/main.js`: Eustacia Recovery must not restore fatigue; separate Cure and Warp.
14. (S) `src/main.js`: death keeps the dungeon and monsters (ours regenerates and clears progress); decide on gift retention after verification.
15. (S) `src/main.js`, `src/quest.js`: gift points and champion affinity bits; training cost 1 aid (ours 3); StarFrost.
16. (S) Verify in KEmulator: unstored spell damage, the suspected no-op spells, gifts on death.
