# OpenDawnstar

A from-scratch, reverse-engineered browser reimplementation of **The Elder
Scrolls Travels: Dawnstar** (Vir2L Studios / Bethesda Softworks, 2003,
J2ME). No original code or bytecode is included or executed — every
mechanic here was traced from the original's binary data files and
rebuilt in plain JavaScript, cross-checked against an independent Python
decompilation and UESP's wiki.

**[Play it in your browser](https://0x695.github.io/OpenDawnstar/)** 

## Status: playable, not finished

This is a real, working game — character creation, a first-person dungeon
crawler, combat, spells and skills based on the original's formulas, shops,
a champion/traitor mystery and save/continue. But it's **not a final,
polished release**.

### Where it differs from the original

- **The traitor mystery is simplified.** The clue text is our own, a single
  clue from an innocent champion names the traitor, you can keep accusing
  until you're right, and there's no final boss fight.
- **Champions are in the wrong place.** They stand in camp; in the original
  they're found inside dungeons 3, 12, 21 and 30.
- **Dungeons aren't linked correctly.** Each zone is a straight chain
  instead of the original's north/east/south/west layout.
- Some mechanics are simplified, including fatigue drain, level-up bonuses
  and timed ailments. `PORT_NOTES.md` has the stage-by-stage detail.

### Rough edges

- The UI needs another pass. For example, the original's bottom-panel icons
  are missing.
- On phone-sized screens the page is wider than the display and some
  buttons need scrolling.
- Class and difficulty cards can't be selected with the keyboard.

## Controls

| Action | Keys |
|---|---|
| Move forward / back | Up / Down, or W / S |
| Turn | Left / Right, or A / D |
| Attack, open or talk | Space or Enter |
| Resize the minimap | M or * |
| Options menu | Esc or O |

On-screen buttons cover movement and actions on touch devices.

## Running it

No build step, no dependencies. It's static files.

```
python3 -m http.server 8000
```
then open `http://localhost:8000`. (Must be served over http(s) — opening
`index.html`/`game.html` directly via `file://` won't work, the game
fetches its data files.)

Or just push this repo to GitHub Pages — see below.

## Deploying

Settings → Pages → Deploy from branch → `main` / root. That's it, it's a
static site.

## What's real vs. simplified

Two documents cover this in detail:

- **`PORT_NOTES.md`** — the full stage-by-stage development log: what was
  traced exactly from the original's data, what was cross-verified
  against an independent decompilation, and what's an honest,
  clearly-flagged substitution where the original couldn't be traced.
- **`COMPARISON.md`** — how this compares to playing on original hardware
  or through a J2ME emulator (and why the emulator route was abandoned).

## Credits

- Original game: **Vir2L Studios**, published by **Bethesda Softworks /
  ZeniMax Media**, 2003.
- [jet082/TES-Mobile-Decomp-Python-Port](https://github.com/jet082/TES-Mobile-Decomp-Python-Port)
  — an independent Python decompilation used throughout as a
  cross-reference to verify formulas and data layouts.
- [samioan/tes-travels-remastered](https://github.com/samioan/tes-travels-remastered)
  and [drakolordx7/tes_travels_pc](https://github.com/drakolordx7/tes_travels_pc)
  — further decompilation notes, used to check how the original behaves.
- [UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar) — wiki documentation
  used to fact-check game structure, quest content, and mechanics.

## License & disclaimer

The code in this repository is original work, released under the MIT
License (see `LICENSE`). Sprite assets extracted from the original game
are included for visual fidelity and belong to their original rights
holders.

OpenDawnstar is an unofficial, non-commercial fan project and is not
affiliated with, endorsed by, or sponsored by ZeniMax Media Inc.
