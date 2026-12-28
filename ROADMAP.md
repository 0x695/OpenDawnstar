# OpenDawnstar roadmap

OpenDawnstar ships as the **web** game and as **Windows**, **Linux** and
**Android** releases.

| Phase | Goal | Done when |
|---|---|---|
| 1. Faithful | Fix everything; gameplay matches the 2003 original 1:1 | A full playthrough behaves like the original, start to victory |
| 2. QoL 2026 | Make it comfortable to play today, without changing the rules | Plays well in a browser, including on phones |
| 3. Releases | The same game as a download | Windows, Linux and Android builds are on GitHub Releases |

Phases run in order. Phase 1 is the reference that the later phases are
checked against.

Not planned: a remake or remaster, and a Steam Deck build.

---

## Phase 1: fix everything, 1:1 with the original

Where the behaviour below comes from: the decompilation notes listed under
[References](#references). Confirm each item against the decompiled source,
or the game running in KEmulator, before building it.

### 1.0 Known bugs

- [x] Continuing a game could reset the character to level 1
- [x] Camp used the ice textures
- [x] Credits named a repacker instead of Vir2L Studios
- [x] Page is wider than a phone screen; buttons fall below the fold
- [x] Class and difficulty cards can't be selected with the keyboard
- [x] "Load Game" is meaningless next to autosave on every move

### 1.1 Groundwork

- [x] Automated tests for formulas, dungeon generation and save/load
- [x] Split `src/main.js` into screens, game state and rules
- [x] Versioned save format, so later changes don't break existing saves

### 1.2 World

- [x] Link dungeons by the north/east/south/west table in `geomin.json`
- [x] Walk across level borders, including seeing into the next level
- [x] Place the four champions inside dungeons 3, 12, 21 and 30
- [x] Remove or hide the extra dungeon 1, which the original doesn't have

### 1.3 Real-time play

The original runs on a 4 ticks per second clock; ours is turn-based.

- [x] Fight in the first-person view instead of a separate combat screen
- [x] Monsters move, and attack on their own timer
- [x] Attack and spell cooldowns
- [x] Strafing
- [x] Fatigue: spent by each step, regained over time
- [x] Camping to rest, with ambushes
- [x] See monsters, chests and bags at middle and far distance

### 1.4 Character and items

- [x] All 25 spells (5 work today), including learning and readying them
- [x] Ailments (poison, blind and the rest) and timed effects
- [x] Level-up with a choice of attributes (+3 / +2 / +1)
- [x] Inventory actions: equip, unequip, drop, use, learn
- [x] Pack size limit and dropped item bags
- [x] Original monster selection and loot tables
- [x] Selling at shops, and Jakar's special items

### 1.5 Quest and ending

- [x] Eustacia: rumors, cure, warp, recovery
- [x] Champions: train, give, befriend, threaten, ask, warp
- [x] Original rumor and clue text from `npcstrings.json`
- [x] Clue log
- [x] "Reveal Traitor", once, with consequences
- [x] Timed monster waves and the final boss
- [x] Victory and game-over screens

### 1.6 Look and feel

- [x] Bottom-panel action icons that change with what's ahead
- [x] Message popups in the view
- [x] Menus, intro, splash and death screens matching the original
- [x] Compare screen by screen with original screenshots. Every screen was
      compared and fixed (see `docs/spec/screens.md`). Level Up was captured by
      forcing it open in a patched copy of the game.

A scripted playthrough reaches victory with all seven classes. It has not been
compared, run for run, with the original in an emulator.

### 1.7 Original vs. added

Things this port added: sound, difficulty levels, touch controls, minimap
sizes, the dungeon browser, the top-down map and 100 starting gold.

- [x] An "Original" setting, on by default, that turns the additions off
      (touch controls stay)

---

## Phase 2: QoL update 2026

Every item is optional or presentation-only. The "Original" setting keeps
Phase 1 behaviour.

**Controls**
- [x] Rebindable keys
- [x] Better touch layout, with swipe to move and turn

**Interface**
- [x] Layout that scales cleanly from phone to widescreen
- [x] Full map with fog of war
- [x] Quest journal
- [x] Item comparison and sorting
- [x] Tooltips and a short tutorial

**Saving**
- [x] Several save slots
- [x] Export and import saves

**Comfort**
- [x] Volume slider
- [x] Adjustable game speed and pause
- [x] Text size and colour-blind options

**Web**
- [x] Installable, works offline
- [x] Favicon and social preview tags
- [x] Gameplay screenshots for the page and the listing

**Extras**
- [x] Achievements
- [x] Seed input for custom dungeons

Built, with the Original setting off, and clicked through in the browser,
including rebound keys, swipe (synthetic touch events), icon hold-hints, the
colour-blind bars, and offline play and updates in headless Edge. Not yet
tried: a real phone (gestures, installing).

Run `npm run precache` before every deploy (a test fails when the list is stale).

---

## Phase 3: releases

The web version stays the main one. The other builds wrap the same code,
so there is only one game to maintain.

- [x] Package the web game for Windows (Tauri, `src-tauri/`). A standalone
      program and an installer
- [x] Runs offline, with full screen and window scaling
- [x] Saves survive updates, and can be moved to and from the web version
      (update simulated by running a copy of the program elsewhere)
- [x] Android APK with touch controls (see the README)
- [x] Linux AppImage and .deb, built by GitHub Actions
- [x] Publish on GitHub Releases

The sprites and data come from the original game and belong to their rights
holders. A GitHub download avoids store review, but that doesn't change who
owns them.

---

## References

- [samioan/tes-travels-remastered](https://github.com/samioan/tes-travels-remastered): decompiled Dawnstar with a class map
- [drakolordx7/tes_travels_pc](https://github.com/drakolordx7/tes_travels_pc): notes on rendering, input, menus and saves
- [jet082/TES-Mobile-Decomp-Python-Port](https://github.com/jet082/TES-Mobile-Decomp-Python-Port): Python port
- [peaktcord/Raingrasp](https://github.com/peaktcord/Raingrasp): C++ recreation with reference frames (GPL-3.0)
- [UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar): wiki

Use these to learn how the original behaves, and write our own code. This
project is MIT; copying from them would bring in other licenses.
