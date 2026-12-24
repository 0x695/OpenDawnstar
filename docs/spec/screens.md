# Screen comparison with the original

The original jar was run in FreeJ2ME-Plus at its native 176x208 and compared with
this port's screens, which are drawn at the same size. Where the emulator could
not reach a screen, it was matched against the decompiled drawing code instead.

| Screen | Status | Notes |
|---|---|---|
| Vir2L / mForma copyright card | matched | Same layout, text and logos. |
| Title card (TES TRAVELS / DAWNSTAR) and loading bar | **fixed** | The port used the images packed in `imgfiles.lmp`. The original shows the `splashtop.png` / `splashbot.png` stored at the root of the jar (152x48 and 152x30, gold serif). Those are now used. |
| Main menu | matched | Title bar, rows, soft key. The extra "Settings" row is the port's own and holds the Original switch. |
| New Game class list | matched | |
| "You selected" menu | matched | |
| Class info (scrolling text) | **fixed** | Line pitch is 16 px (was 13.75), the last line is clipped rather than snapped, text uses Arial bold 12 px so line wraps match, and the Ok soft key no longer has a focus box. |
| "Character Created" message | matched | |
| Name entry | not comparable | The original uses the emulator's native text box. |
| Introduction pages | **fixed** | Same font and line pitch as class info; wrap is now close. |
| Camp / dungeon view, bottom panel, popup, zoomed minimap, CAMPING | matched | Earlier pass, with original screenshots. |
| Global list/message layout (title 14 px, body 176 px, soft bar 18 px, 17 px row pitch, first row at y=19 or y=40 after a prompt, message line pitch 16) | **fixed** | Measured from the emulator and applied in `style.css`; title and soft-key text now sit on the same baseline as the original. |
| Options menu | matched | 10 rows fit with no scroll arrow. |
| Stats | **fixed** | Blank lines between the sections, as the original builds them. |
| Inventory, Skills, Skill Info, Spells | matched | |
| Spell Info | **fixed** | Lines are the bare spell name, skill, cost and description (no "Spell:" / "Skill:" labels). |
| Clue Log list | **fixed** | The original has an empty prompt line above the names. |
| Save progress, Quit confirm ("Quit?", Select only), Help list and Goal page | matched | |
| Load with no save | **fixed** | In-game text is now the original's "No game is available for loading. Press OK to return to main menu." |
| Eustacia (Welcome, Rumors, Cure, Warp, Recovery texts) | matched | Layout checked; texts come from the original data. |
| Shops (Weapon Peddler, Jakar's): menu, Buy What?, Sell What?, results | **fixed** | The original prompts are just "Buy What?" / "Sell What?" (the gold line is only on the shop menu). |
| Sell confirm (equipped item) | **fixed** | Title is the shop's name, prompt "You may sell X for N. Confirm?", rows No then Yes, no Cancel key. |
| Death ("You're Dead!") | **fixed** | 14 px, regular-weight italic, centred, then back in the camp. |
| Reveal Traitor (warning, Yes/No, Who?) | **fixed** | The question has Yes then No rows and only Select; before, "No" was the Back key. |
| Inventory item screen (Drop, Unequip ...) | matched | |
| Exiting / copyright farewell | matched | |
| Level Up | **fixed** | Rows are the bare attribute names under "Original" (the port's running totals only show with it off). Compared in the emulator by forcing the screen open in a patched copy of the jar; scrolling past six rows was not checked. |
| Game Over | **matched** (emulator) | Captured after a siege overran the camp: title, 9-line text (typos included) and the Ok soft key are identical to ours. |
| Credits | **fixed** (emulator) | Matched except the original's "Vir2L Studos" typo in the last line, now reproduced. |
| Victory! | **matched** (emulator) | Shown by pointing the original's own game-over check at its Victory screen in a patched copy (a real win needs a correct accusation plus the boss kill). Title, text (3 lines joined) and the Ok soft key match ours; Ok goes to Exiting, as ours does. |
| Champion menus | **fixed** (emulator) | Reached by editing a save to stand beside Alhavara (level 3, 24,19: our generator put her on the same tile). Menu, Train/Give/Ask lists, Befriend/Threaten messages and `Aid: n` match. Fixed: Give lists equipped items as `E:Club` (no space), and Warp to camp has rows Yes and No with Cancel/Select. |
| Heavy armour shop | **matched** (emulator) | Greeting, Buy/Sell, and the stock and prices match ours. |
| Note | | Reaching the siege end for real: more than 5 live monsters in the level ends the game, so each wave must be hunted down. The emulator's passive character was overrun in under a minute. |

Emulator keys: the digit row of FreeJ2ME-Plus is flipped against the phone
keypad, so keyboard 1 opens Options (game key 7) and 3 interacts (game key 9).

Also learned: the original's Enter key is mapped to code 10 in the emulator, so
soft keys (Q / W) were used in its menus.
