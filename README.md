<p align="center">
  <img src="docs/images/banner.svg" alt="OpenDawnstar: an open-source reimplementation of The Elder Scrolls Travels: Dawnstar (2003)" width="820">
</p>

<p align="center">
  <b>The 2003 phone RPG <i>Dawnstar</i>, rebuilt from its data files up.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-playable-5fd4e8?style=flat-square" alt="status: playable">
  <img src="https://img.shields.io/badge/platform-Browser-17365a?style=flat-square" alt="platform: browser">
  <img src="https://img.shields.io/badge/code-MIT-5fd4e8?style=flat-square" alt="code: MIT">
</p>

<h3 align="center"><a href="https://0x695.github.io/OpenDawnstar/">▶ Play it in your browser</a></h3>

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
| ✅ | Characters | all seven classes |
| ✅ | Dungeons | the original's generator, in first person |
| ✅ | Combat | real time, the original's formula |
| ✅ | Saving | saves as you move |
| 🟡 | Shops | you can't sell yet |
| 🟡 | Spells | 5 of 25 |
| 🟡 | Traitor mystery | simplified, with new clue text |
| ✅ | World layout | the original's 36 linked dungeons |
| ⬜ | Final boss and ending | |
| ⬜ | Phone layout | |
| ⬜ | Windows download | |

## Controls

**Move** arrows or WASD · **Strafe** Q/E · **Act** Space or Enter · **Attack** 1 · **Cast** F · **Next spell** R · **Camp** C · **Minimap** M · **Options** Esc

On touch devices, use the on-screen buttons.

## Run it yourself

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Needs only Python, or any other static web server.

## More

[How it was built](PORT_NOTES.md) · [Roadmap](ROADMAP.md) · [Compared with the original](COMPARISON.md)

Thanks to [jet082](https://github.com/jet082/TES-Mobile-Decomp-Python-Port), [samioan](https://github.com/samioan/tes-travels-remastered), [drakolordx7](https://github.com/drakolordx7/tes_travels_pc) and [UESP](https://en.uesp.net/wiki/Dawnstar:Dawnstar), whose work this was checked against.

---

<sub>Code: <a href="LICENSE">MIT</a>. Sprites from the original game are included and belong to their rights holders. Unofficial fan project, not affiliated with ZeniMax Media.</sub>
