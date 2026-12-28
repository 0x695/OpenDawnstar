<p align="center">
  <img src="docs/images/banner.svg" alt="OpenDawnstar: an open-source reimplementation of The Elder Scrolls Travels: Dawnstar (2003)" width="820">
</p>

<p align="center">
  <b>The 2003 phone RPG <i>Dawnstar</i>, rebuilt from its data files up.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-playable-5fd4e8?style=flat-square" alt="status: playable">
  <img src="https://img.shields.io/badge/platform-Browser_%7C_Windows_%7C_Linux_%7C_Android-17365a?style=flat-square" alt="platform: browser, Windows, Linux, Android">
  <img src="https://img.shields.io/badge/code-MIT-5fd4e8?style=flat-square" alt="code: MIT">
</p>

<h3 align="center"><a href="https://0x695.github.io/OpenDawnstar/">▶ Play it in your browser</a></h3>

<h3 align="center"><a href="https://github.com/0x695/OpenDawnstar/releases/latest">⬇ Download for Windows, Linux or Android</a></h3>

<p align="center">
  <img src="docs/images/hero.png" alt="OpenDawnstar: a stone corridor in camp, an ice dungeon, and a Dark Highwayman" width="800">
</p>

OpenDawnstar is an open-source reimplementation of **The Elder Scrolls Travels: Dawnstar** (Vir2L Studios / Bethesda, 2003, J2ME). It is not an emulator: the rules were traced from the original's data files and rebuilt in JavaScript. **You don't need a copy of the game.**

## Features

- A whole mystery: explore thirty-six dungeons, fight monsters, unmask the traitor
- The original's first-person view and sprites, with seven classes to play
- Any modern browser, nothing to install; keyboard or touch

## Status

✅ done · 🟡 partly · ⬜ not yet

| | Feature | Notes |
|:---:|---|---|
| ✅ | Characters | seven classes, skills, level-up choices |
| ✅ | Dungeons | the original's generator and 36 linked levels, in first person |
| ✅ | Combat | real time, ailments, camping and ambushes |
| ✅ | Spells and items | all 25 spells; equip, use, drop, loot bags |
| ✅ | Shops | buying and selling |
| ✅ | Traitor mystery | the original's rumors and clues |
| ✅ | Siege, final boss and endings | |
| ✅ | Saving | saves as you move, plus the original's one save slot |
| ✅ | Look | compared screen by screen with the original ([results](docs/spec/screens.md)) |
| ✅ | Phones | touch controls |
| ✅ | Downloads | Windows, Linux and Android ([releases](https://github.com/0x695/OpenDawnstar/releases/latest)) |

The screens were checked against the original in an emulator. A whole playthrough has not been compared with it, so
rules such as item and spell behaviour rest on the decompiled code. Known differences are listed at the end of each
file in [docs/spec](docs/spec).

## Original setting

**Settings → Original** is on by default: the game as in 2003. Turning it off adds sound, three difficulty levels,
a top-down map, three minimap sizes, a dungeon browser, a Leave button, 100 starting gold instead of 50, a skippable
splash and a few extra hints. Neither way lets you leave the siege.

## Controls

**Move** arrows or WASD (2/8 too) · **Strafe** Q/E or 4/6 · **Act** Space or Enter · **Attack** 1 · **Use** 9 ·
**Cast** 3 or F · **Next spell** 5 or R · **Camp** 0 or C · **Map** * or M · **Options** 7, O or Esc

On touch devices, use the on-screen buttons.

## Run it yourself

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Needs only Python, or any other static web server.

## Windows app

The same game in a window, built with [Tauri](https://tauri.app). It needs Rust, Node and the Visual Studio C++ build tools. F11 toggles full screen. Saves stay inside the app; move them to or from the web version with Settings, Export Saves and Import Saves.

Get the installer from the releases page. It is not code-signed, so Windows may warn before running it. To build it:

```sh
npx @tauri-apps/cli@2 build
```

The installer lands in `src-tauri/target/release/bundle/nsis/`, the program itself is `src-tauri/target/release/opendawnstar.exe`.

## Linux app

The same Tauri wrapper as an AppImage and a .deb. The "Linux build" workflow on GitHub (`.github/workflows/linux.yml`) builds both and attaches them to the run:

```sh
gh workflow run linux.yml
```

To build on Linux itself, install Rust, Node and the [Tauri system packages](https://tauri.app/start/prerequisites/#linux), then run `npx @tauri-apps/cli@2 build` in the repository root. Run the AppImage after `chmod +x`, or install the .deb with `sudo apt install ./<file>.deb`.

## Android app

The same game as an APK for Android 8 or later: full screen, touch controls, no internet permission. Building it needs Node, a JDK and the Android SDK (build tools and a platform); there is no Gradle step and nothing is downloaded.

```sh
npm run apk
```

The result is `android/build/OpenDawnstar.apk`. It is signed with the SDK's debug key unless `ODS_KEYSTORE`, `ODS_KEY_ALIAS` and `ODS_KEYSTORE_PASSWORD` name your own. An update must be signed with the same key as the installed app, or Android will only install it after an uninstall, which deletes the saves. Export Saves in Settings keeps a copy.

## More

[How it was built](PORT_NOTES.md) · [Roadmap](ROADMAP.md) · [Compared with the original](COMPARISON.md)

Thanks to [jet082](https://github.com/jet082/TES-Mobile-Decomp-Python-Port), [samioan](https://github.com/samioan/tes-travels-remastered), [drakolordx7](https://github.com/drakolordx7/tes_travels_pc) and [UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar), whose work this was checked against.

---

<sub>Code: <a href="LICENSE">MIT</a>. Sprites from the original game are included and belong to their rights holders. Unofficial fan project, not affiliated with ZeniMax Media.</sub>
