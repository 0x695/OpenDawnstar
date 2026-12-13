// Top-down Canvas renderer + keyboard movement for a generated dungeon.
// Deliberately simple/clean rather than a replica of the original's
// first-person corridor-view renderer (see PORT_NOTES.md for why).

import { WALL, MONSTER, PORTAL, CHEST, NPC, flagsAt, levelName } from './sim/world.js';

const TILE = 16;

function colorOf(flags) {
  if (flags & WALL) return '#0a0806';
  if (flags & MONSTER) return '#8a2f2f';
  if (flags & CHEST) return '#b8952f';
  if (flags & NPC) return '#c9a15a';
  if (flags & PORTAL) return '#4a2f8a';
  return '#3a2f22'; // floor
}

export function mountDungeonView(container, opts) {
  const { world, getPos, onStep, onFace } = opts;
  container.innerHTML = `
    <div class="screen">
      <h1 id="dg-title"></h1>
      <p class="sub" style="opacity:.65">Arrow keys / WASD to move. Walk into red tiles to fight, gold tiles for loot.</p>
      <canvas id="dg-canvas" style="width:100%;image-rendering:pixelated;border:1px solid #4a3c28;display:block;margin:0 auto;"></canvas>
      <div class="touch-pad">
        <div></div>
        <button class="touch-btn" id="tp-up" aria-label="Up">\u2191</button>
        <div></div>
        <button class="touch-btn" id="tp-left" aria-label="Left">\u2190</button>
        <div></div>
        <button class="touch-btn" id="tp-right" aria-label="Right">\u2192</button>
        <div></div>
        <button class="touch-btn" id="tp-down" aria-label="Down">\u2193</button>
        <div></div>
      </div>
      <div class="btn-row"><button class="btn secondary" id="dg-leave">Leave</button><button class="btn secondary" id="view-toggle">First-Person View</button><button class="btn secondary" id="dg-options">Options</button></div>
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
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = colorOf(flagsAt(world, player.level, x, y));
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    ctx.fillStyle = '#cbaa5c';
    ctx.beginPath();
    ctx.arc(player.x * TILE + TILE / 2, player.y * TILE + TILE / 2, TILE / 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Arrows are compass directions here: face that way, then step.
  function tryMove(dir) {
    onFace(dir);
    if (onStep(dir, false).moved) draw();
  }

  const keyHandler = (e) => {
    switch (e.key) {
      case 'ArrowUp': case 'w': case 'W': tryMove(1); e.preventDefault(); break;
      case 'ArrowDown': case 's': case 'S': tryMove(3); e.preventDefault(); break;
      case 'ArrowLeft': case 'a': case 'A': tryMove(4); e.preventDefault(); break;
      case 'ArrowRight': case 'd': case 'D': tryMove(2); e.preventDefault(); break;
      case 'Escape': case 'o': case 'O':
        window.removeEventListener('keydown', keyHandler);
        if (opts.onOptions) opts.onOptions();
        e.preventDefault();
        break;
    }
  };
  window.addEventListener('keydown', keyHandler);

  const touchBindings = [
    ['tp-up', () => tryMove(1)],
    ['tp-down', () => tryMove(3)],
    ['tp-left', () => tryMove(4)],
    ['tp-right', () => tryMove(2)],
  ];
  touchBindings.forEach(([id, fn]) => {
    const el = container.querySelector('#' + id);
    if (el) el.addEventListener('click', fn);
  });

  container.querySelector('#dg-leave').addEventListener('click', () => {
    window.removeEventListener('keydown', keyHandler);
    if (opts.onLeave) opts.onLeave();
  });
  const optionsBtn = container.querySelector('#dg-options');
  if (optionsBtn) optionsBtn.addEventListener('click', () => {
    window.removeEventListener('keydown', keyHandler);
    if (opts.onOptions) opts.onOptions();
  });

  draw();

  return () => window.removeEventListener('keydown', keyHandler);
}
