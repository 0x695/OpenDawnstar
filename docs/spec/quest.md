# Quest and screens: behaviour specification

Covers Eustacia, the four champions, rumors and clues, the traitor reveal, the siege waves and boss,
endings, death, every menu screen and the save contents. Read from the decompiled original (class
names as renamed in the reference). Nothing here has been checked in an emulator; items marked
UNCERTAIN need that or a second reading. Companion files: `world.md`, `character.md`, `realtime.md`.

Notation:

- `s[g][i]` is string `i` of group `g` in `assets/data/npcstrings.json`.
- `<TAG>` is a placeholder. One substitution replaces only the first occurrence, so a string with
  several tags is substituted once per value, in order (`Util.replace`).
- `R(n)` is a uniform integer 1..n (`Util.randomInt`).
- Citations are `Class.method`.

## 1. NPCs

| id | NPC | kind | string group | position |
|---|---|---|---|---|
| 0 | Weapon Peddler | peddler | 0 | camp (12,12) |
| 1 | Heavy Armor Peddler | peddler | 1 | camp (6,11) |
| 2 | Light Armor Peddler | peddler | 2 | camp (7,7) |
| 3 | Jakar's | peddler | 3 | camp (12,8) |
| 4 | Eustacia | quest giver | 4 | camp (12,6) |
| 5 | Alhavara | champion | 5 | level 3 |
| 6 | Beatrice | champion | 6 | level 12 |
| 7 | Chung | champion | 7 | level 21 |
| 8 | Delacroix | champion | 8 | level 30 |

(`Shop.NAMES`, `Shop.SHOP_X/Y`, `DungeonGenerator`.) Champions are not in camp. Their tile is picked
during generation and carries tile bit 32; see `world.md` 4.4 for the positions.

The player talks to an NPC by pressing the action key (9) while the tile directly ahead is the NPC's
(`Player.npcInFront`, `GameCanvas.openNpcDialogue`).

## 2. String map (`Shop.loadDialogue`)

Groups 0..3 (peddlers): `0` greeting, `1` not enough gold, `2` bought.

Group 4 (Eustacia, 14 strings):

| index | use |
|---|---|
| 0, 1, 2 | first-visit greeting, joined with a blank line |
| 3..8 | rumor framing for rumor step 0..5, each with `<TAG>` |
| 9 | cure done |
| 10 | warp: no saved location |
| 11 | warp: returned |
| 12 | recovery done |
| 13 | greeting after a death |

Groups 5..8 (champions, 16 strings each):

| index | use |
|---|---|
| 0 | first greeting |
| 1..3 | later greetings, one at random |
| 4 | action already used |
| 5..8 | befriend outcome 0..3 |
| 9, 10 | threaten reply (only 9 is reachable, see 6.3) |
| 11 | gift not wanted |
| 12..14 | gift accepted, value 1..3 |
| 15 | not enough aid (Train and Ask) |

Group 9 (generic, 77 strings):

| index | use |
|---|---|
| 0 | inventory full |
| 1 | skill learned (tag: skill) |
| 2 | skill rank raised (tags: skill, old, new) |
| 3 | introduction page 1 |
| 4, 5 | introduction page 2 (5 is controls help) |
| 6..17 | traitor rumor fragments, six (true, negated) pairs: north wall, east wall, argued with governor, ice tribes, Emperor's aid, gates |
| 18..41 | statements about a champion, 6 per champion (Alhavara 18..23, Beatrice 24..29, Chung 30..35, Delacroix 36..41). Order inside a block: north wall, east wall, argued, ice tribes, Emperor's aid, preparations before the attack |
| 42..65 | the contradicting version of 18..41, same layout |
| 66 | reveal warning |
| 67 | reveal confirmation question |
| 68, 69 | attack announcement |
| 70 | correct accusation |
| 71 | never used |
| 72 | wrong accusation (tag: traitor) |
| 73 | game over (tag: traitor) |
| 74, 75, 76 | victory |

## 3. Greetings and menu entry (`GameCanvas.openNpcDialogue`, `Shop.dialogue` action 1, `ESGame.commandAction1`)

```
text = greeting(npc)
if text is not null: popup titled with the NPC name; OK -> NPC menu
else:                NPC menu directly
```

- Peddler: always `s[id][0]`.
- Champion: first visit returns `s[id][0]` and clears `firstVisit[id]`; later visits return
  `s[id][R(3)]` (indices 1..3).
- Eustacia: see 4.1.

NPC menus (all have Cancel, which returns to the game):

| NPC | prompt | entries |
|---|---|---|
| peddler | "Your gold: N" | Buy, Sell |
| Eustacia | "Welcome" | Rumors, Cure, Warp, Recovery |
| champion | "Aid: N" | Train, Give, Befriend, Threaten, Ask a question, Warp |

Result popups return to the NPC menu on OK, with the tag refreshed (`ESGame.setAidPointsForNPC`).

## 4. Eustacia (`Shop.dialogue` case 4, `ESGame.handleNPCChoices`, `handleNPCAction`)

### 4.1 Greeting and rumor step

State: `rumorStep` (0..5, saved), `giftPoints` (total, see 6.5), `deathGreeting` (bool, saved).

```
if firstVisit[4]:
    firstVisit[4] = false; rumorStep = 0
    text = s4[0..2], preceded by s4[13] if deathGreeting
else:
    if advancement(giftPoints) > rumorStep: rumorStep += 1      # at most one per visit
    text = s4[13] if deathGreeting else none
deathGreeting = false
```

`advancement(p)` (`ESGame.getGameAdvancementLevel`):

| gift points | 0..16 | 17..28 | 29..37 | 38..48 | 49..61 | 62+ |
|---|---|---|---|---|---|---|
| level | 0 | 1 | 2 | 3 | 4 | 5 |

`deathGreeting` is also dropped by the next step forward or back.

### 4.2 Rumors

State: six flags `rumor[f]` (event flags 90..95).

```
shown = number of set rumor flags
if shown <= rumorStep and shown < 6:
    f = the R(6 - shown)-th fragment not yet shown
    set rumor[f]
    text = s4[3 + rumorStep] with <TAG> = s9[5 + OFFSET[traitor][f]]
else:
    text = a short "no new rumors" line (hard-coded, not in the string file)
```

`OFFSET[traitor][f]`, traitor 0..3 (`Shop.RUMOR_STRING_OFFSET`):

| traitor | f=0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Alhavara | 1 | 3 | 5 | 8 | 10 | 12 |
| Beatrice | 1 | 2 | 4 | 7 | 9 | 12 |
| Chung | 2 | 3 | 6 | 7 | 10 | 11 |
| Delacroix | 2 | 4 | 5 | 8 | 9 | 11 |

So one rumor is available at step 0, and one more each time the step rises. Rumors are true facts
about the unnamed traitor; comparing them with champions' statements identifies who it is.

### 4.3 Cure, Recovery

- Cure: free; clears the whole ailment mask; `s4[9]`.
- Recovery: free; health and magicka to max, fatigue unchanged; `s4[12]`.

### 4.4 Warp

A list: "Your last location", then every champion already visited (`firstVisit` false), in id order.

- Last location: with no saved camp mark show `s4[10]`; otherwise move to the mark and show `s4[11]`,
  then return to the game.
- Champion: go straight to the game on level 3/12/21/30, one tile south of that champion, facing north.

## 5. Peddlers (`ESGame.handleNPCChoices`)

Stock (item ids, `Shop.SHOP_STOCK`): Weapon 1-5, 7-10, 12-15, 17-20; Heavy 22-25, 32-35, 47-50;
Light 27-30, 37-40, 42-45; Jakar's 87-91, 93-96.

- Buy: list "Buy What?" as "name (buy price)". Too little gold: `s[id][1]`. Full pack: a hard-coded
  "pack is too full" line. Success: `s[id][2]`. Bought items are not equipped.
- Sell: list "Sell What?" as "name (sell price)". Gift items are refused (hard-coded line). An
  equipped item asks a No/Yes confirmation first.

## 6. Champions

### 6.1 State, per champion (`Shop`)

`aid` (shown as "Aid"), `befriendState` (`questState1`), `threatenState` (`questState2`),
`interactions` (counted, never read), `firstVisit`. All saved.

### 6.2 Shared roll (`Player.rollShopOutcome`, `Player.rollOutcome`)

```
skill = skillValue(Speechcraft, with attribute bonus)     # includes -1 below 7 fatigue, +4 StarFrost
if threaten: skill += 3
diff = skill - befriendState[champion]                    # befriendState for BOTH actions
defChance = clamp(20 - 5*diff, 10, 95)
atkChance = clamp(20 + Personality/2 + 5*diff, 10, 95)    # base Personality, integer division
a = R(100); d = R(100)
defOk = a <= defChance; atkOk = d <= atkChance
atkOk and not defOk -> 3
defOk and not atkOk -> 0
otherwise           -> 2 if d >= a else 1                 # both succeed, or both fail
```

`contest(atkChance, defChance)` in `src/combat.js` already matches this.

### 6.3 Befriend and Threaten

Befriend, only if `befriendState == 0` (otherwise `s[id][4]`):

| outcome | Speechcraft xp | aid | befriendState | reply |
|---|---|---|---|---|
| 0 | 0 | 0 | 1 | `[5]` |
| 1 | 2 | 0 | stays 0 (may retry) | `[6]` |
| 2 | 5 | +1 | 1 | `[7]` |
| 3 | 8 | +1 | 1 | `[8]` |

Threaten, only if `threatenState == 0` (otherwise `s[id][4]`):

| outcome | Speechcraft xp | aid | threatenState |
|---|---|---|---|
| 0 | 0 | 0 | 2 |
| 1 | 2 | 0 | 2 |
| 2 | 5 | +1 | 1 |
| 3 | 8 | +1 | 1 |

The threaten reply is always `[9]`: its variant depends on an argument the menu always passes as 0,
not on the outcome. `[10]` is unreachable. Speechcraft xp goes through normal skill advancement, so
it can raise the rank and count towards a level-up.

### 6.4 Train

List "Train What?" of the champion's three skills as "name (rank)":

| champion | skill indices |
|---|---|
| Alhavara | 7 Light Armor, 8 Long Blade, 10 Restoration |
| Beatrice | 1 Alteration, 3 Conjuration, 4 Destruction |
| Chung | 0 Axe, 2 Blunt Weapon, 5 Heavy Armor |
| Delacroix | 6 Illusion, 12 Short Blade, 13 Speechcraft |

```
if aid == 0: show s[id][15]
else:
    aid -= 1
    if rank == 0: rank = 1;  show s9[1]
    else:         rank += 1; show s9[2]
```

Cost is 1 aid. No cap is checked, and no skill xp, level progress or attribute flag is granted
(`Shop.rumorFor`, a misleadingly named training function; `Shop.isValidShopAction`).

### 6.5 Give (`Shop.dialogue` action 4, `Shop.questFlagsFor`)

List "Give What?" of the whole inventory, equipped items prefixed "E:". An empty pack shows a
hard-coded "nothing to give" line.

```
if befriendState == 2 or threatenState == 2: reply [11], item kept      # i.e. after a failed threaten
else:
    v = 0
    if item category == 11: v = (affinityByte >> shift) & 3     # shift 6,4,2,0 for champions 5..8
    if v > 0: remove item; aid += v; befriendState = 0; threatenState = 0
    reply [11 + v]
```

The affinity byte is the field called `tier` in `itemsin.json`, read unsigned. Gift items are ids
52..85. An accepted gift re-opens Befriend and Threaten.

Gift points (`Player.pickUpDroppedItem`) are a separate counter: the item's `subType` (1, 3 or 5) is
added when a category-11 item is first picked up from a chest or monster bag. A player-dropped item
does not count again. Giving an item away does not reduce the total. Only Eustacia's rumor step and
the Stats screen read it.

### 6.6 Ask a question

With `aid == 0`, show `s[id][15]`. Otherwise:

1. "Ask about what?" topics `what` 0..5: North wall defense, East wall defense, Arguing with
   governor, Imperial aid, Ice tribes, Gates before attack.
2. "Ask about whom?" the other three champions, `whom` 0..2 in id order.

```
c = id - 5
target = whom + 1 if whom >= c else whom
perm = [0, 1, 2, 4, 3, 5]                 # topics 3 and 4 are swapped in the string blocks
A = s9[18 + 6*target + perm[what]]
B = s9[42 + 6*target + perm[what]]
key = 18*c + 3*what + whom                # event flags 0..71: "c was asked this"
alt = 72 + 3*what + whom                  # event flags 72..89: "answer was B"

if flag[key]:                             # repeat: free
    answer = B if flag[alt] else A
else:
    flag[key] = true; aid -= 1; answer = A
    if c == traitor:
        suspicion = min(3, suspicion + 1)
        if suspicion == 2 or (suspicion == 3 and nextInt(100) < 20):
            answer = B; flag[alt] = true
```

Only the traitor lies: for certain on the second new question put to them, then with 20% on each
later one. Original bug: `alt` is not keyed by champion, so repeating a question to an innocent
champion can show B if the traitor's B flag has the same `(what, whom)`.

### 6.7 Champion Warp

"Warp to camp", Yes/No. Yes: go to camp (13,6) facing west WITHOUT changing the camp mark
(`Player.markCampAndReturnToTown(true)`, ESGame screen 69). No: back to the menu.

## 7. Resets (`Shop.reset`, `Player.levelUp`, `Player.resetState`)

A level-up resets all champion and Eustacia conversation state: every `firstVisit` true, all `aid` 0,
`befriendState`, `threatenState`, `interactions` 0, `deathGreeting` false. Consequences: unspent aid
is lost, Warp offers no champion until revisited, and Eustacia replays her introduction with
`rumorStep` back to 0. Event flags (rumors seen, questions asked) survive.

A new game also rolls `traitor = R(4) - 1` (at class selection), and clears flags and suspicion.

## 8. Clue Log (`ESGame.newClueLogUI`)

Options > Clue Log: a list of the four champion names and "Rumors". An entry opens a popup; OK returns
to the list, Cancel to Options.

```
Rumors:       for f in 0..5: if rumor[f]: line s9[5 + OFFSET[traitor][f]]        # no framing text
Champion v:   for what in 0..5, whom in 0..2:
                  if flag[18*v + 3*what + whom]:
                      line = B if (v == traitor and flag[alt]) else A           # as in 6.6, c = v
empty:        a hard-coded "no information yet" line
```

It lists what champion `v` said, not what was said about them. Rumor lines are in fragment order, not
order heard.

## 9. Reveal Traitor (`ESGame.newRevealUI`, `newRevealWhomUI`, `commandAction1`)

Options > Reveal Traitor, available at any time:

1. Popup `s9[66]`.
2. "Reveal Traitor", question `s9[67]`, Yes/No. No returns to Options.
3. "Who is the Traitor?": the four champions (Cancel returns to Options).
4. Popup: `s9[68]`, `s9[69]`, then either `s9[70]` (correct) or `s9[72]` with the true traitor's name.
   A correct answer sets `correct = true` (the reference field is misleadingly named `newGamePlus`)
   and grants StarFrost. Either way the player is moved to camp (9,9) facing north.
5. OK: `ambushTimer = 1`, `specialEncounterResolved = true`, back to the game.

A wrong answer does not end the game by itself. No once-only guard was found, so the reveal can be
repeated, which restarts the timer (UNCERTAIN whether `correct` can then stay true after a later
wrong answer).

StarFrost (`Player.grantStarFrostItem`): sets a +4 bonus on every skill value and adds item 100. With a
full pack it first removes item 87 (Warp Rune) if held, otherwise the non-equipped item with the
lowest non-zero sell price. Death removes the bonus.

## 10. Siege waves and boss (`GameCanvas.tickPerSecond`)

```
each second of unpaused game time, while ambushTimer >= 0:
    t = ++ambushTimer                     # starts at 1, so the first value seen is 2
    value = schedule[correct].get(t, 0); if t == 140: value = 42
    if value > 0:
        repeat: x, y = 1 + R(17), 1 + R(17) until trySpawnMonsterNear(x, y, value) on the current level
        if monsters on the current level > 5: GAME OVER
        else: HUD message "Enemy arrived!"
```

Schedule as `second:value`:

- Correct accusation: 3:4, 20:16, 35:7, 38:18, 53:12, 68:20, 70:22, 85:24, 100:26, 115:28, 117:30,
  127:31, 132:32
- Wrong accusation: 5:4, 16:16, 28:8, 38:20, 42:21, 55:22, 66:23, 77:24, 88:25, 99:26, 105:27,
  115:28, 118:29, 127:30, 132:31
- Both: 140 -> boss

The values are NOT monster ids. Only 41 and 42 force a monster type; any other value is used as the
difficulty TIER of a random spawn (`trySpawnMonsterNear`; `character.md` 6.4, `world.md` 7). The spawn
helper tries neighbouring offsets of the chosen point: x-1, x+1, y-1, y+1, y+3.

- The waves follow the player: they spawn on whatever level the player is on. A level that already
  holds more than 5 monsters ends the game at the next wave, so in practice the player has to stay in
  camp and kill them.
- Overflow is the only game over. Dying to damage is not (section 11).
- Killing the boss (type 42, "Gehenoth Thriceborn") shows Victory immediately
  (`GameCanvas.resolveMonsterDeath`).
- `ambushTimer` and `correct` are not saved. Loading a save stops the waves; the reveal can be run again.

### 10.1 End screens (`ESGame.newEndOfGameUI`, `newGameOverUI`)

| screen | title | body | then |
|---|---|---|---|
| Victory | "Victory!" | `s9[74]`, `s9[75]`, `s9[76]` | OK -> "Exiting" copyright popup -> Exit ends the app |
| Game over | "Game Over" | `s9[73]` with traitor name | same |

`s9[75]` mentions a gold reward; no code adding it was found (UNCERTAIN).

## 11. Death, camp mark, roaming Gehenoth

Death (`GameCanvas.run`, `processIdleTick`, `Player.resetState(true)`): black "You're Dead!" screen for
5 s; health, magicka and fatigue to max; every non-equipped item removed; StarFrost bonus, ailments,
timers, effects and buffs cleared; player at camp (13,6) facing west; `deathGreeting = true`. Gold,
level, skills, gift points, camp mark and the world stay. UNCERTAIN: the decompilation removes gift
items too, while UESP and our code keep them.

Camp mark: stepping onto a camp portal (tile bit 8) saves level, position and facing and moves to
camp. Warp Rune (item 87): in camp with a mark, return to it; elsewhere save the mark and go to camp.
See `world.md` 3.3.

Monster 41 (roaming Gehenoth) can appear when camping (`GameCanvas.enterCampState`: not yet resolved,
level > 3, 1 in 10). Killing it sets `specialEncounterResolved`, which the reveal also sets. Details in
`realtime.md` 9. UNCERTAIN: no assignment of `roamingSpecialMonsterPresent = true` was found except on
load.

## 12. Screens (`ESGame.commandAction1`, `Screen`, `LoadingScreen`)

### 12.1 Start-up and new game

1. The very first launch only shows a "Welcome / recycle the power" popup and exits (platform quirk;
   do not reproduce).
2. Loading screen, then Vir2L copyright card (2 s), carrier logo (1 s).
3. Main Menu: New Game, Continue Game, Help, Credits, Exit.

```
New Game -> "Select a Class:" (7 classes) -> "You selected: X": See Class Info | Create Character
  See Class Info -> popup: race class, Level, Health, Magicka, Fatigue, 8 attributes, skills with rank > 0
  Create Character -> popup "Character Created! Press 'Ok' to enter a name"
    -> "Enter name" (max 10; fewer than 3 shows an alert)
    -> "Creating New Game Please Wait" -> "Welcome" popup (welcome-to-the-game line)
    -> "Introduction" s9[3] -> "Introduction" s9[4] + s9[5] -> game
```

The game starts in camp (9,9) facing north with the class's starting items and 50 gold
(`Player.applyClassTemplate`, `resetState(false)`). Our 100 gold is a recorded user choice.

- Continue Game: "Loading Game Please Wait". With no save, popup "Unavailable" (no game available,
  press OK), back to where it was opened from.
- Help: list of 12 titles with Cancel; each opens its text. `assets/data/help_sections.json` matches
  the original grouping of `helptext.json` exactly.
- Credits: popup with Game Design (Anthony Gill, Greg Gorden), Art (Mark Jones), Programming (Marc
  Ilgen, Roland Kemp), Technical Director (Andrew Friedman) and a copyright line.
- Exit: "Quit?" / "Are you sure?" Yes/No; Yes shows "Exiting" and ends the app.

### 12.2 Options (in game, key 7; Back returns to the game)

In order, first entry preselected: Stats, Inventory, Clue Log, Skills, Spells, Save Game, Load Game,
Help, Reveal Traitor, Quit Game.

| screen | contents and navigation |
|---|---|
| Stats | name, class, "Level N (xp/10)", Health, Magicka, Fatigue as current/max; "Status ailments:" list or "None"; "Gift points found: N"; "Attributes:" 8 base values. No gold, no race |
| Inventory | prompt "Your gold: N"; entries "E: name" when equipped; select -> item screen with tooltip and Drop, Equip or Unequip, Learn, Use as applicable; returns to the list keeping the selection (`character.md` 5) |
| Clue Log | section 8 |
| Skills | "Your Skills:", "name: rank" for rank > 0 only; select -> "Skill Info" popup |
| Spells | "Your Spells:"; select -> "Spell Info" with "Ready Spell" |
| Save Game | "Saving Game Please Wait", then back to the GAME. On failure "Save Error", then exit |
| Load Game | loads at once, no confirmation |
| Help | as above, returns to Options |
| Reveal Traitor | section 9 |
| Quit Game | "Quit?" Yes: "Exiting" and the app ends, without saving. No: Options |

### 12.3 Level-up and HUD popups

"Level Up": choose an attribute three times (+3, +2, +1) from those flagged by skill rank-ups; repeats
allowed; no Cancel (`ESGame.newLevelUpUI`, `character.md` 4). Completing it triggers the reset in
section 7. HUD messages have a priority and last 3 s (`realtime.md` 13).

## 13. Save contents (`ESGame.saveGameState`, `loadGameState`, `Player.toBytes`, `writeMasterListsToRecordStore`, `writeOtherStateInfoToBytes`)

One manual save slot. No autosave.

| block | contents |
|---|---|
| character | name, class, race; level, level xp, current/max health, magicka, fatigue; attribute-increase flags; gold; 16 attribute slots; magicka factor; 14 skills x 3 (rank, bonus, xp); inventory (up to 24: id with sign = equipped, per-item data), 7 equipped slots; known spells, readied spell; gift points, rumor step; ailment mask and timers; level, x, y, facing; camp mark level, x, y, facing; 25 effect timers; combat target; temporary armor bonus; 3 buff flags; one packed byte (traitor, suspicion, encounter flags); 96 event flags |
| monsters | every level 1..36 (reference array index), 28 bytes each |
| chests | every level, 8 bytes each |
| dropped bags | levels 0..36, 7 bytes each |
| other | next item and monster spawn ids; `firstVisit` (9); `interactions`, `aid`, `befriendState`, `threatenState` (4 each); `deathGreeting` |

Not saved: `ambushTimer`, `correct`, StarFrost bonus, pending level-up. Camp (level index 0) monsters
are not saved. Champion positions are regenerated.

Original bug, not to be reproduced (recommendation): the packed byte is written with a shift of
`2 + suspicion` because of operator precedence but read with a shift of 2, so a save made with
suspicion > 0 can load a different traitor, suspicion and encounter flags.

## 14. Original quirks: decision needed

A 1:1 port would keep these unless chosen otherwise: threaten reply ignores the outcome (6.3);
befriend state used as the threaten difficulty (6.2); training has no cap (6.4); repeat-question flag
collision (6.6); level-up wipes aid and replays introductions (7); reveal repeatable (9); waves lost
on load (10). Recommended to fix: the save byte bug (13), the first-launch exit (12.1).

## Gaps in our code

Current layout: `src/quest.js` (rules), `src/screens/{menus,creation,options,encounters,npcs}.js`,
`src/session.js`, `src/play.js`, `src/save.js`, `src/data.js`.

### Divergences found

Eustacia and clues

- Greeting is `s4[0]` every time; no death line, rumor step, Rumors, Cure or Warp.
- "Rest & Heal" also restores fatigue.
- Accusation buttons and a clue list sit on Eustacia's screen; Options has neither Clue Log nor Reveal Traitor.
- Clues are our own text that names the traitor outright (`buildClue`). No rumors, no questions, no lying logic.

Champions

- They stand in camp; greeting is always index 0; no menu structure, Ask or Warp.
- Roll uses raw Speechcraft rank (no attribute bonus or StarFrost) and `gifted` count as difficulty; no
  per-action lock; no Speechcraft xp; generic replies instead of `[4]..[10]`.
- Gift auto-picks the first gift item, always gives 2 aid, ignores affinity and the failed-threaten refusal.
- Training costs 3 aid (original 1) and shows our own messages.
- No level-up reset of champion state. The teachable-skill table is correct, as is `contest`.

Peddlers

- No Buy/Sell menu, no selling, no pack limit, bought items auto-equip. Stock lists and positions are correct.

Endgame and death

- No siege waves, boss, StarFrost, Victory or Game Over. Accusation just shows a win/lose card.
- "You have fallen" card regenerates the dungeon and erases progress; keeps gift items; wakes via normal camp entry.
- No camp mark or Warp Rune flow; no gift points.

Screens

- Main menu lacks Exit and adds Settings and mute (deliberate extras, keep if wanted). No splash,
  "Character Created / Press Ok" step, welcome or two introduction pages (`s9[3..5]`).
- Class choice and class info use a different layout; info shows extra starting gear.
- Continue is a hub with Resume, Browse All Dungeons and Inventory.
- Options lacks Clue Log and Reveal Traitor and preselects Inventory. Stats shows gold, lacks xp/10,
  ailments and gift points, and reads class-table attributes. Skills shows all 14 with caps and no info
  popup. Spells cannot ready a spell. Save returns to Options; Load confirms; Quit saves and goes to the
  main menu.

Saves

- Autosave on every step. Only one dungeon's dead monsters and opened chests persist. No event flags,
  champion or Eustacia state per this spec, camp mark, gift points or bags. Quest state is stored apart
  from progress, so Load does not roll it back.

### Changes, in dependency order

| # | size | change | files |
|---|---|---|---|
| 1 | M | New quest state (flags, traitor, suspicion, rumor step, per-champion fields, firstVisit, gift points, deathGreeting); save it together with the rest of the game; migration from `SAVE_VERSION` 1 (keep traitor, reset the rest) | `src/quest.js`, `src/save.js`, `src/session.js` |
| 2 | M | Pure rule functions: greeting, rumor, shared roll, befriend, threaten, train, give, ask, clue log, reset; tests with a scripted RNG | `src/quest.js`, `test/` |
| 3 | S | List-menu and popup screen helpers matching the original flow (title, prompt, entries, Cancel/OK targets) | `src/screens/menus.js` or new `src/screens/ui.js` |
| 4 | M | Champion screens on the helpers: menu, train, give, befriend, threaten, ask, warp | `src/screens/npcs.js` |
| 5 | M | Eustacia screens; remove clue list and accuse buttons | `src/screens/npcs.js` |
| 6 | S | Champions into levels 3/12/21/30, out of camp (see `world.md`) | `src/dungeonGenReal.js`, `src/play.js` |
| 7 | M | Camp mark, Warp Rune, warps and arrival points | `src/play.js`, `src/screens/npcs.js`, `src/save.js` |
| 8 | S | Gift points on pickup; level-up hook calls the champion reset (needs the level-up screen from `character.md`) | `src/screens/encounters.js`, `src/skillProgression.js`, `src/quest.js` |
| 9 | S | Clue Log and Reveal Traitor in Options; StarFrost | `src/screens/options.js`, `src/quest.js` |
| 10 | M | Siege waves, boss, Victory and Game Over (needs real-time tick and persistent level monsters, `realtime.md`) | `src/play.js`, `src/quest.js`, `src/screens/encounters.js` |
| 11 | S | Death: keep the world, keep progress, wake at (13,6) W, 5 s screen; settle gift retention first | `src/screens/encounters.js`, `src/play.js` |
| 12 | M | Peddler Buy/Sell menus and limits | `src/screens/npcs.js`, `src/save.js` |
| 13 | S | Intro flow: splash, character-created step, welcome and introduction pages | `src/screens/creation.js`, `src/screens/menus.js` |
| 14 | M | Options screens: order, Stats, Skills info, spell readying, Save/Load/Quit behaviour; decide on autosave, Continue hub and dungeon browser as optional extras | `src/screens/options.js`, `src/screens/menus.js`, `src/save.js` |
