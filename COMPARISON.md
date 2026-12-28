# OpenDawnstar: three ways to play Dawnstar in 2026 — a comparison

Three approaches were tried or are theoretically available for playing
*The Elder Scrolls Travels: Dawnstar* (2003, J2ME/MIDP-1.0) today. This
document compares them plainly, including where this web port is *less*
faithful than it could be, and where it's arguably *more* reliable than
running the original.

1. **Original hardware** — a real J2ME phone running the actual `.jar`.
2. **J2ME emulator (J2ME.js)** — the actual original `.jar`, run through a
   browser-based Java bytecode interpreter. Tried first, in this project's
   earliest stages.
3. **This web port** — a from-scratch rewrite in plain JS/HTML5, built by
   reverse-engineering the original's binary data and cross-referencing
   an independent Python decompilation plus UESP wiki pages.

## Summary

| | Original hardware | J2ME emulator | This web port |
|---|---|---|---|
| Runs today, no setup | No, dead ecosystem | Yes, but fragile | Yes |
| Mechanical fidelity | 100% by definition | 100% in theory | High; screens checked against the running original, rules not run for run |
| Reliable in practice | N/A (unobtainable) | **No**, hit unresolved bugs | Yes |
| Touch/mobile support | No | No | Yes |
| Audio | None (game is silent) | None | Added, off with the "Original" setting |
| Save/continue | RMS on-device | Unclear/untested | Manual save and autosave |
| Can be inspected/fixed | No | No (black box) | Yes |

## Why the emulator route was abandoned

J2ME.js runs the *actual, unmodified* original bytecode, which sounds
like the obviously more faithful choice. In practice, across this
project's early stages, it was genuinely unreliable:

- The character-naming screen's confirm command silently failed to wire
  up in the "compatible" kernel (`updateCommands Error: command is null`
  in the console) — a real bug in the emulator's Form-command handling
  for this specific jar, not something we could fix from the outside.
- Switching kernels changed behavior inconsistently; no kernel reliably
  got past early setup.
- No touch controls, no save/continue, no way to add anything the
  original didn't have (even something as simple as sound).
- Being a black box, none of these problems were fixable — the only
  lever available was "try a different kernel and hope."

Running the real bytecode is more *authentic* in principle, but
authenticity that doesn't reliably run isn't more useful than a faithful
rewrite that does.

## Fidelity

The rules were read from a reconstruction of the original's code and
reimplemented; [docs/spec](docs/spec) records how the original behaves, area
by area, with the open points marked UNCERTAIN. Data tables are byte-exact
parses of the original files.

What is still unsettled:

- The screens were compared with the original running in an emulator
  ([results](docs/spec/screens.md)), but no playthrough has been compared run
  for run. Dungeon layouts and most champion positions are unconfirmed.
- A few behaviours where the sources disagree, such as whether gifts survive
  death (here they do).
- Additions that stay even with the "Original" setting on, such as touch
  buttons and autosave.

The "Gaps in our code" sections of the specs and [PORT_NOTES.md](PORT_NOTES.md)
list the rest.
