# OpenDawnstar roadmap

| Phase | Goal | Done when |
|---|---|---|
| 1. Faithful | Fix everything; gameplay matches the 2003 original 1:1 | A full playthrough behaves like the original, start to victory |
| 2. QoL 2026 | Make it comfortable to play today, without changing the rules | Plays well on phone, desktop and gamepad |
| 3. Remaster | Same game, rebuilt presentation | New visuals and audio on top of the Phase 1 rules |

Phases run in order. Phase 1 is the reference that Phases 2 and 3 are
checked against.

[Native versions](#platforms) follow: Android first, then Windows, Linux
and Steam Deck.

---

## Phase 1: fix everything, 1:1 with the original

Where the behaviour below comes from: the decompilation notes listed under
[References](#references). Confirm each item against the decompiled source,
or the game running in KEmulator, before building it.

### 1.0 Known bugs

- [x] Continuing a game could reset the character to level 1
- [x] Camp used the ice textures
- [x] Credits named a repacker instead of Vir2L Studios
- [ ] Page is wider than a phone screen; buttons fall below the fold
- [ ] Class and difficulty cards can't be selected with the keyboard
- [ ] "Load Game" is meaningless next to autosave on every move

### 1.1 Groundwork

- [ ] Automated tests for formulas, dungeon generation and save/load
- [ ] Split `src/main.js` into screens, game state and rules
- [ ] Versioned save format, so later changes don't break existing saves

### 1.2 World

- [ ] Link dungeons by the north/east/south/west table in `geomin.json`
- [ ] Walk across level borders, including seeing into the next level
- [ ] Place the four champions inside dungeons 3, 12, 21 and 30
- [ ] Remove or hide the extra dungeon 1, which the original doesn't have

### 1.3 Real-time play

The original runs on a 4 ticks per second clock; ours is turn-based.

- [ ] Fight in the first-person view instead of a separate combat screen
- [ ] Monsters move, and attack on their own timer
- [ ] Attack and spell cooldowns
- [ ] Strafing
- [ ] Fatigue: spent by each step, regained over time
- [ ] Camping to rest, with ambushes
- [ ] See monsters, chests and bags at middle and far distance

### 1.4 Character and items

- [ ] All 25 spells (5 work today), including learning and readying them
- [ ] Ailments (poison, blind and the rest) and timed effects
- [ ] Level-up with a choice of attributes (+3 / +2 / +1)
- [ ] Inventory actions: equip, unequip, drop, use, learn
- [ ] Pack size limit and dropped item bags
- [ ] Original monster selection and loot tables
- [ ] Selling at shops, and Jakar's special items

### 1.5 Quest and ending

- [ ] Eustacia: rumors, cure, warp, recovery
- [ ] Champions: train, give, befriend, threaten, ask, warp
- [ ] Original rumor and clue text from `npcstrings.json`
- [ ] Clue log
- [ ] "Reveal Traitor", once, with consequences
- [ ] Timed monster waves and the final boss
- [ ] Victory and game-over screens

### 1.6 Look and feel

- [ ] Bottom-panel action icons that change with what's ahead
- [ ] Message popups in the view
- [ ] Menus, intro, splash and death screens matching the original
- [ ] Compare screen by screen with original screenshots

### 1.7 Original vs. added

Things this port added: sound, difficulty levels, touch controls, minimap
sizes, the dungeon browser, the top-down map and 100 starting gold.

- [ ] An "Original" setting, on by default, that turns the additions off
      (touch controls stay)

---

## Phase 2: QoL update 2026

Every item is optional or presentation-only. The "Original" setting keeps
Phase 1 behaviour.

**Controls**
- [ ] Rebindable keys and gamepad support
- [ ] Better touch layout, with swipe to move and turn

**Interface**
- [ ] Layout that scales cleanly from phone to widescreen
- [ ] Full map with fog of war
- [ ] Quest journal
- [ ] Item comparison and sorting
- [ ] Tooltips and a short tutorial

**Saving**
- [ ] Several save slots
- [ ] Export and import saves

**Comfort**
- [ ] Volume slider
- [ ] Adjustable game speed and pause
- [ ] Text size and colour-blind options

**Web**
- [ ] Installable, works offline
- [ ] Favicon, screenshots and social preview tags

**Extras**
- [ ] Achievements
- [ ] Seed input for custom dungeons

---

## Phase 3: remake / remaster

Same rules and story, new presentation. Start with a prototype of one
dungeon and decide on the direction before committing to the rest.

**Decide first**
- [ ] Remaster (sharper 2D, same grid view) or remake (real 3D)
- [ ] Whether the renderer runs well on every [platform](#platforms)
- [ ] Art source: new original art avoids depending on the game's assets

**Presentation**
- [ ] 3D or high-resolution renderer with smooth movement and turning
- [ ] Lighting, fog, snow and ice effects
- [ ] New monster, champion and item art with animations
- [ ] Original music and ambient sound

**Content (clearly separate from the original campaign)**
- [ ] New dungeons and quests
- [ ] Mod support

---

## Platforms

The browser version stays the main one. The others wrap the same code, so
there is only one game to maintain.

### Android (during or after Phase 2)

Needs the Phase 2 touch layout and offline support.

- [ ] Package as an APK (for example with Capacitor)
- [ ] Full screen, back button, and pause/resume without losing progress
- [ ] Save export and import, to move between browser and phone
- [ ] Test on real phones and tablets
- [ ] Publish APKs on GitHub Releases

### Windows, Linux and Steam Deck (eventually)

Needs the Phase 2 gamepad support.

- [ ] Desktop builds for Windows and Linux (for example with Tauri or Electron)
- [ ] Full screen and window scaling
- [ ] Steam Deck: fully playable by controller at 1280×800, readable text,
      on-screen keyboard for the character name
- [ ] Linux package that is easy to add to Steam on the Deck (AppImage or
      Flatpak)

### Before publishing to any store

The sprites and data come from the original game and belong to their rights
holders, so Google Play, Steam and similar stores are likely to reject or
remove a build that includes them. A store release would need either
original art and text, or an import step where players supply their own
copy of the game.

---

## References

- [samioan/tes-travels-remastered](https://github.com/samioan/tes-travels-remastered): decompiled Dawnstar with a class map
- [drakolordx7/tes_travels_pc](https://github.com/drakolordx7/tes_travels_pc): notes on rendering, input, menus and saves
- [jet082/TES-Mobile-Decomp-Python-Port](https://github.com/jet082/TES-Mobile-Decomp-Python-Port): Python port
- [peaktcord/Raingrasp](https://github.com/peaktcord/Raingrasp): C++ recreation with reference frames (GPL-3.0)
- [UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar): wiki

Use these to learn how the original behaves, and write our own code. This
project is MIT; copying from them would bring in other licenses.
