// Top-down Canvas renderer + keyboard movement for a generated dungeon.
// Deliberately simple/clean rather than a replica of the original's
// first-person corridor-view renderer (see PORT_NOTES.md for why).

import { WALL, MONSTER, BAG, PORTAL, CHEST, NPC, FACING_DELTA, flagsAt, levelName } from './sim/world.js';
import { effectiveFatigue, effectiveHp, effectiveMagicka, isBlind } from './sim/effects.js';
import { actionHandlers, bindControls, bindSwipe, keyMap } from './controls.js';
import { readiedSpell } from './sim/step.js';
import { bindPadButton, clearOnLeave, createRepeater } from './hold.js';
import { isTouchUi } from './platform.js';
import { clockIntervalMs, gameSpeed } from './realtime.js';

const TILE = 16;

function colorOf(flags) {
  if (flags & WALL) return '#0a0806';
  if (flags & MONSTER) return '#8a2f2f';
  if (flags & CHEST) return '#d4a017';
  if (flags & BAG) return '#8a6a3a';
  if (flags & NPC) return '#efe0a8';
  if (flags & PORTAL) return '#4a2f8a';
  return '#3a2f22'; // floor
}

// Same contract as mountFirstPersonView. The whole view is this port's, so it
// is only mounted with Original off.
export function mountDungeonView(container, opts) {
  const { world, getPos, sim, request, onLeave, onOptions } = opts;
  const touch = isTouchUi();
  container.innerHTML = `
    <div class="screen">
      <h1 id="dg-title"></h1>
      ${touch ? '' : `<p class="sub" style="opacity:.65">Arrow keys / WASD to move. Face a red tile and press Space or 1 to attack, 3 or F to cast, 5 or R to change spell, 0 or C to camp. Face a chest (deep yellow) and press Space or 1 to open it, and walk over brown tiles for dropped items. Light yellow tiles are people.</p>`}
      ${touch ? '<div class="fp-slot">' : ''}<canvas id="dg-canvas" style="width:100%;image-rendering:pixelated;border:1px solid #4a3c28;display:block;margin:0 auto;"></canvas>${touch ? '</div>' : ''}
      <div class="hud-line" id="dg-status"></div>
      <div class="touch-pad">
        <button class="touch-btn small" id="tp-cast" aria-label="Cast spell">Cast</button>
        <button class="touch-btn" id="tp-up" aria-label="Up">\u2191</button>
        <button class="touch-btn small" id="tp-cycle" aria-label="Next spell">Spell</button>
        <button class="touch-btn" id="tp-left" aria-label="Left">\u2190</button>
        <button class="touch-btn" id="tp-act" aria-label="Attack or use">\u2022</button>
        <button class="touch-btn" id="tp-right" aria-label="Right">\u2192</button>
        <div></div>
        <button class="touch-btn" id="tp-down" aria-label="Down">\u2193</button>
        <div></div>
      </div>
      <div class="btn-row">${onLeave ? '<button class="btn secondary" id="dg-leave">Leave</button>' : ''}<button class="btn secondary" id="view-toggle">First-Person View</button><button class="btn secondary" id="dg-camp">Camp</button><button class="btn secondary" id="dg-options">Options</button>${touch ? '<button class="btn secondary" data-pause>Pause</button>' : ''}</div>
    </div>
  `;

  const canvas = container.querySelector('#dg-canvas');
  const ctx = canvas.getContext('2d');

  function draw() {
    const player = getPos();
    const { size } = world.level(player.level);
    container.querySelector('#dg-title').textContent = levelName(player.level);
    if (canvas.width !== size * TILE) {
      canvas.width = canvas.height = size * TILE;
      canvas.style.maxWidth = `${size * TILE}px`;
    }
    // Blind: the map shows nothing but where you stand.
    const blind = isBlind(sim.player);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = blind ? '#000' : colorOf(flagsAt(world, player.level, x, y));
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    const cx = player.x * TILE + TILE / 2;
    const cy = player.y * TILE + TILE / 2;
    ctx.fillStyle = '#cbaa5c';
    ctx.beginPath();
    ctx.arc(cx, cy, TILE / 2.5, 0, Math.PI * 2);
    ctx.fill();
    const [dx, dy] = FACING_DELTA[player.facing];
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx + dx * 5 - 2, cy + dy * 5 - 2, 4, 4);
    if (sim.camp.mode) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CAMPING', canvas.width / 2, canvas.height / 2);
    }
    drawStatus();
  }

  function drawStatus() {
    const p = sim.player;
    const id = readiedSpell(p);
    const parts = [
      `HP ${effectiveHp(p)}/${p.maxHp}`, `MP ${effectiveMagicka(p)}/${p.maxMagicka}`,
      `Fatigue ${effectiveFatigue(p)}/${p.maxFatigue}`,
    ];
    if (id) parts.push(world.data.spells[id - 1].name);
    if (sim.popup.lines) parts.push(sim.popup.lines.join(' ').trim());
    container.querySelector('#dg-status').textContent = parts.join(' \u00b7 ');
  }

  // Arrows are compass directions here: face that way, then step.
  const move = (dir) => () => request({ move: dir });
  const actions = actionHandlers({ request, onOptions });

  const unbindKeys = bindControls(container, keyMap({
    ...actions,
    forward: move(1), right: move(2), back: move(3), left: move(4),
  }), {
    'dg-leave': onLeave,
    'dg-options': actions.options,
    'dg-camp': actions.camp,
  });
  // The pad: holding a direction repeats it (hold.js).
  const repeater = createRepeater();
  for (const [id, dir] of [['tp-up', 1], ['tp-right', 2], ['tp-down', 3], ['tp-left', 4]]) {
    bindPadButton(container.querySelector(`#${id}`), move(dir), { repeater, move: dir });
  }
  for (const [id, handler] of [['tp-act', actions.act], ['tp-cast', actions.cast], ['tp-cycle', actions.cycle]]) {
    bindPadButton(container.querySelector(`#${id}`), handler);
  }
  const unbindHold = clearOnLeave(repeater);
  // Swipe the way you want to go; tap to act.
  const unbindSwipe = bindSwipe(canvas, {
    up: move(1), right: move(2), down: move(3), left: move(4), tap: actions.act,
  });
  const unbind = () => { unbindKeys(); unbindSwipe(); unbindHold(); };

  draw();

  // Before each game tick: the direction still held, if any.
  const tick = () => {
    if (sim.camp.mode) return;
    const held = repeater.due(clockIntervalMs(gameSpeed(), false));
    if (held !== null) request({ move: held });
  };

  return { draw, tick, destroy: unbind };
}
