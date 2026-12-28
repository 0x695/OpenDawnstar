<p align="center">
  <img src="docs/images/banner.svg" alt="OpenDawnstar: an open-source reimplementation of The Elder Scrolls Travels: Dawnstar (2003)" width="820">
</p>

<p align="center">
  <b>The 2003 phone RPG <i>Dawnstar</i>, rebuilt from its data files up.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/release-1.0.0-5fd4e8?style=flat-square" alt="release: 1.0.0">
  <img src="https://img.shields.io/badge/platform-Browser_%7C_Windows_%7C_Linux_%7C_Android-17365a?style=flat-square" alt="platform: browser, Windows, Linux, Android">
  <img src="https://img.shields.io/badge/code-MIT-5fd4e8?style=flat-square" alt="code: MIT">
</p>

<h3 align="center"><a href="https://0x695.github.io/OpenDawnstar/">▶ Play it in your browser</a></h3>

<h3 align="center"><a href="https://github.com/0x695/OpenDawnstar/releases/latest">⬇ Download for Windows, Linux or Android</a></h3>

<p align="center">
  <img src="docs/images/hero.png" alt="OpenDawnstar: a stone corridor in camp, an ice dungeon, and a Dark Highwayman" width="800">
</p>

OpenDawnstar is an open-source reimplementation of **The Elder Scrolls Travels: Dawnstar** (Vir2L Studios / Bethesda, 2003, J2ME). It is not an emulator: the rules were traced from the original's data files and rebuilt in JavaScript. **You don't need a copy of the game.**

## Download

Or skip the download and [play in the browser](https://0x695.github.io/OpenDawnstar/).

| Platform | File on the [releases page](https://github.com/0x695/OpenDawnstar/releases/latest) | To install |
|---|---|---|
| Windows 10/11 | `..._x64-setup.exe` | Run it. It is not code-signed, so Windows may warn. |
| Linux | `..._amd64.AppImage` | `chmod +x`, then run it |
| Debian, Ubuntu, Mint | `..._amd64.deb` | `sudo apt install ./<file>.deb` |
| Android 8+ | `OpenDawnstar.apk` | Open it on the phone and allow the install |

Saves stay inside each app. To move them, turn **Settings → Original** off, then use Export Saves and Import Saves.

## Features

- The whole mystery: thirty-six dungeons, real-time fights, four champions, one traitor, the siege and both endings
- The original's generator, first-person view and sprites, with seven classes
- Keyboard, mouse or touch; the web version installs as an app and works offline
- Optional extras with Original off: rebindable keys, a full map, a quest journal, several save slots, game speed
  and pause, text size and colour-blind options, achievements and custom dungeon seeds

## How faithful is it?

The screens were compared with the original running in an emulator ([results](docs/spec/screens.md)). A whole
playthrough has not been compared run for run, so rules such as item and spell behaviour rest on the decompiled code.
Known differences are listed at the end of each file in [docs/spec](docs/spec).

## Original setting

**Settings → Original** is on by default: the game as in 2003. Turning it off adds sound, three difficulty levels,
a top-down map, three minimap sizes, a dungeon browser, a Leave button, 100 starting gold instead of 50, a skippable
splash and a few extra hints. Neither way lets you leave the siege.

## Controls

**Move** arrows or WASD (2/8 too) · **Strafe** Q/E or 4/6 · **Act** Space or Enter · **Attack** 1 · **Use** 9 ·
**Cast** 3 or F · **Next spell** 5 or R · **Camp** 0 or C · **Map zoom** * or M · **Options** 7, O or Esc

With Original off: **Full map** N · **Journal** J

On touch devices, use the on-screen buttons.

## Run the web version yourself

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Needs only Python, or any other static web server.

## Build the apps

All of them ship the same web files. The finished builds are on the releases page.

**Windows** (Rust, Node, Visual Studio C++ build tools; F11 toggles full screen):

```sh
npx @tauri-apps/cli@2 build
```

The installer lands in `src-tauri/target/release/bundle/nsis/`.

**Linux:** run the same command on Linux with the [Tauri system packages](https://tauri.app/start/prerequisites/#linux), or let GitHub build it:

```sh
gh workflow run linux.yml
```

**Android** (Node, a JDK and the Android SDK; no Gradle, nothing is downloaded):

```sh
npm run apk
```

The result is `android/build/OpenDawnstar.apk`. It is signed with the SDK's debug key unless `ODS_KEYSTORE`, `ODS_KEY_ALIAS` and `ODS_KEYSTORE_PASSWORD` name your own. An update must be signed with the same key as the installed app, or Android will only install it after an uninstall, which deletes the saves.

## More

[How it was built](PORT_NOTES.md) · [Roadmap](ROADMAP.md) · [Compared with the original](COMPARISON.md)

Thanks to [jet082](https://github.com/jet082/TES-Mobile-Decomp-Python-Port), [samioan](https://github.com/samioan/tes-travels-remastered), [drakolordx7](https://github.com/drakolordx7/tes_travels_pc) and [UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar), whose work this was checked against.

---

<sub>Code: <a href="LICENSE">MIT</a>. Sprites from the original game are included and belong to their rights holders. Unofficial fan project, not affiliated with ZeniMax Media.</sub>
