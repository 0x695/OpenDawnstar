# How OpenDawnstar is built

A rewrite of *The Elder Scrolls Travels: Dawnstar* (Vir2L, 2003, J2ME) in plain ES modules, with no build step and
no dependencies. What the original does is described in [docs/spec](docs/spec); each file ends with the known
differences. The stage-by-stage history of earlier versions is in git.

## Data and sprites

The jar's `.lmp` archives repeat: name between `-` characters, 4-byte big-endian offset, 2-byte length. The sprites
are extracted to `assets/img/`, and the data files are parsed byte for byte (as `DataInputStream` reads them, leaving
nothing over) into `assets/data/`:

| Source | JSON | Contents |
|---|---|---|
| `charin.dat` | `charin.json` | classes, races, skills, per-class stats |
| `itemsin.dat` | `itemsin.json` | 101 items |
| `droppeditemsin.dat` | `droppeditemsin.json` | loot grid |
| `spellsin.dat` | `spellsin.json` | 25 spells |
| `monstersin.dat` | `monstersin.json` | 42 monsters, 17 stat bytes each |
| `monsterfilenamesin.dat` | `monsterfilenamesin.json` | monster sprite names |
| `geomin.dat` | `geomin.json` | how the 37 levels link |
| `helptext.dat` | `help_sections.json` | 12 help sections, joined as the original joins them |
| `npcstrings.dat` | `npcstrings.json` | dialogue, rumors and clues |

The data is left as it is. Where the original's help texts run sentences together, the spaces are added on display.

## Code

- `src/sim/` — the rules, pure: no DOM, storage, timers or `Math.random`. Dice come in as `roll(n)` (1..n) and time
  as `elapsedMs`. `step.js` is the 250 ms tick; `world.js` and `levelGen.js` the 37 levels (seed `level * 8000`, with
  `src/javaRandom.js` reproducing `java.util.Random`); `quest.js` the mystery and endings. The shapes they share are in
  [docs/spec/state.md](docs/spec/state.md).
- `src/play.js`, `src/session.js`, `src/realtime.js` — entering levels, the game clock, saving after events.
- `src/screens/` — menus and popups in the original's layout.
- `src/firstPersonView.js`, `src/monsterSprites.js` — the view, panel and minimap; `src/dungeonView.js` — the
  top-down map.
- `src/save.js` — `localStorage` (`dawnstar_` prefix), versioned with migrations. An autosave, one manual slot, and
  the settings.
- `src/controls.js`, `src/audio.js` — keys and touch buttons; synthesized sounds.
- `src/dungeonGen.js` is an early generator that nothing uses.

## Apps

All of them ship the same web files (`tools/make-dist.mjs`).

| App | Wrapper | Build |
|---|---|---|
| Windows | Tauri, `src-tauri/` | `npx @tauri-apps/cli@2 build` |
| Linux | the same, with `tauri.linux.conf.json` | `.github/workflows/linux.yml` |
| Android | a WebView, `android/` | `npm run apk` |

Touch layout, hold-to-repeat and haptics are in `src/css/touch.css`, `src/hold.js` and `src/haptics.js`; `src/back.js`
handles the Android Back button.

## The Original setting

Stored as `dawnstar_original`; on unless it is `0`. The other preferences are kept while it is on.

| Added by the port | With Original on |
|---|---|
| Sound | silent |
| Difficulty | normal (1.0) |
| Minimap of 5, 7 or 9 squares | the original's two: 7 and 17, switched by `*` or M, or the Map Zoom button |
| Top-down map | not offered |
| Dungeon browser | not offered |
| Leave button | not shown |
| 100 starting gold | 50 |
| Skippable splash | plays through |
| Question before Load Game | loads at once |
| Level name and readied spell outside the view | not shown |
| "Equipped." and action notes in the inventory | not shown |

Kept either way:

- Touch buttons (including Camp, Options and Map Zoom), mouse clicks, extra key bindings and the key summary above
  the view: ways to press the original's keys.
- Autosave and Continue: a closed tab would otherwise lose the game.
- A siege that survives saving and loading, so that quitting is not a way out of it.
- "Load saved game" on a finished game's screen, gifts kept on death, the accusation made only once, objects drawn
  across level borders, the Settings menu entry and the site header.

Leave and the dungeon browser are also withheld during the siege with Original off. The original's own ways of moving
(Warp Rune, Eustacia's and the champions' warps, camp portals) work as they did. A warp may land on a monster: the
original does not check, and a monster on the player's tile neither moves nor attacks until they step away.

## Testing

`npm test` runs the rules with scripted dice, checks all 36 generated levels against fingerprints, migrates old saves
and imports every module. Screens are only exercised by using them in a browser.

## Open points

- The screens have been compared with the original in an emulator ([docs/spec/screens.md](docs/spec/screens.md)), but
  no playthrough has been compared run for run. `UNCERTAIN` in the specs marks what most needs it.
- The minimap shows unseen monsters.

## References

[samioan/tes-travels-remastered](https://github.com/samioan/tes-travels-remastered),
[drakolordx7/tes_travels_pc](https://github.com/drakolordx7/tes_travels_pc),
[jet082/TES-Mobile-Decomp-Python-Port](https://github.com/jet082/TES-Mobile-Decomp-Python-Port) and
[UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar), used to learn how the original behaves.
