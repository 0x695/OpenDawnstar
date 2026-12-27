// The full map: the level you are on, drawn on a canvas inside the phone frame,
// with fog of war (only tiles you have seen). A Phase 2 extra: it is off while
// the Original setting is on. Arrows or WASD scroll, Enter or + / - zoom, Escape
// goes back; a drag scrolls too.
import { isOriginal } from '../save.js';
import { session } from '../session.js';
import { renderPhone, escapeHtml } from './ui.js';
import { isTouchUi } from '../platform.js';
import { mountDungeon } from '../play.js';
import { isSeen, coverage } from '../sim/explore.js';
import { WALL, BAG, PORTAL, CHEST, NPC, flagsAt, levelName, levelSize } from '../sim/world.js';

const W = 176;
const H = 138;
const ZOOMS = [4, 6, 9];
const COLORS = {
  fog: '#000', floor: '#d8cfb8', wall: '#38405a', chest: '#e5c13a', npc: '#4aa3ff',
  portal: '#c05cff', bag: '#c98a4b', player: '#3aff3a',
};
const FACING_ANGLE = { 1: 0, 2: Math.PI / 2, 3: Math.PI, 4: -Math.PI / 2 };

export const mapAvailable = () => !isOriginal() && Boolean(session.world && session.pos);

// Tile colour from what the player has seen, or null under fog.
export function tileColor(flags) {
  if (flags & WALL) return COLORS.wall;
  if (flags & CHEST) return COLORS.chest;
  if (flags & NPC) return COLORS.npc;
  if (flags & PORTAL) return COLORS.portal;
  if (flags & BAG) return COLORS.bag;
  return COLORS.floor;
}

export function showMap() {
  if (!mapAvailable()) return;
  const { world } = session;
  const pos = { ...session.pos };
  const size = levelSize(pos.level);
  const explored = session.explored ?? {};
  let zoomIdx = 0;
  let cx = pos.x + 0.5;
  let cy = pos.y + 0.5;

  const pct = Math.round(coverage(explored, pos.level, size) * 100);
  renderPhone('Map', `
    <div class="og-title">${escapeHtml(levelName(pos.level))}</div>
    <canvas class="map-canvas" width="${W}" height="${H}" aria-label="Level map"></canvas>
    <div class="map-legend" aria-label="Legend">
      <span><i style="background:${COLORS.player}"></i>You</span>
      <span><i style="background:${COLORS.chest}"></i>Chest</span>
      <span><i style="background:${COLORS.npc}"></i>Person</span>
      <span><i style="background:${COLORS.portal}"></i>Portal</span>
      <span><i style="background:${COLORS.bag}"></i>Bag</span>
      <span class="map-pct">${pct}% seen</span>
      ${isTouchUi() ? '<span>Drag to move, pinch to zoom</span>' : ''}
    </div>
    <div class="og-soft"><button id="og-back">Back</button><button id="og-ok">Zoom</button></div>
  `, 'map-phone');
  const canvas = document.querySelector('.map-canvas');
  const ctx = canvas.getContext('2d');

  const draw = () => {
    const t = ZOOMS[zoomIdx];
    const px = t;
    const ox = Math.round(W / 2 - cx * px);
    const oy = Math.round(H / 2 - cy * px);
    ctx.fillStyle = COLORS.fog;
    ctx.fillRect(0, 0, W, H);
    const x0 = Math.max(0, Math.floor(-ox / px));
    const x1 = Math.min(size - 1, Math.floor((W - ox) / px));
    const y0 = Math.max(0, Math.floor(-oy / px));
    const y1 = Math.min(size - 1, Math.floor((H - oy) / px));
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (!isSeen(explored, pos.level, size, x, y)) continue;
        ctx.fillStyle = tileColor(flagsAt(world, pos.level, x, y) & ~2);
        ctx.fillRect(ox + x * px, oy + y * px, px, px);
      }
    }
    // Player arrow.
    ctx.save();
    ctx.translate(ox + (pos.x + 0.5) * px, oy + (pos.y + 0.5) * px);
    ctx.rotate(FACING_ANGLE[pos.facing] ?? 0);
    const r = Math.max(3, px * 0.6);
    ctx.fillStyle = COLORS.player;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.7, r * 0.7); ctx.lineTo(0, r * 0.3); ctx.lineTo(-r * 0.7, r * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const pan = (dx, dy) => {
    cx = Math.min(size, Math.max(0, cx + dx));
    cy = Math.min(size, Math.max(0, cy + dy));
    draw();
  };
  const zoom = (dir = 1) => {
    zoomIdx = (zoomIdx + dir + ZOOMS.length) % ZOOMS.length;
    draw();
  };
  const back = () => mountDungeon();

  const KEYS = {
    arrowup: () => pan(0, -1), w: () => pan(0, -1), arrowdown: () => pan(0, 1), s: () => pan(0, 1),
    arrowleft: () => pan(-1, 0), a: () => pan(-1, 0), arrowright: () => pan(1, 0), d: () => pan(1, 0),
    enter: () => zoom(1), '+': () => zoom(1), '=': () => zoom(1), '-': () => zoom(-1),
    escape: back, backspace: back, n: back,
  };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const fn = KEYS[String(e.key).toLowerCase()];
    if (!fn) return;
    e.preventDefault();
    if (!e.repeat || /^arrow|^[wasd]$/i.test(e.key)) fn();
  };
  window.addEventListener('keydown', onKey);

  // One finger drags; two pinch through the zoom steps.
  const fingers = new Map();
  let spread = 0;
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) spread = gap();
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size > 1) {
      const now = gap();
      const ratio = spread ? now / spread : 1;
      const next = ratio > 1.35 ? zoomIdx + 1 : ratio < 0.74 ? zoomIdx - 1 : zoomIdx;
      if (next !== zoomIdx) {
        spread = now;
        zoomIdx = Math.min(ZOOMS.length - 1, Math.max(0, next));
        draw();
      }
      return;
    }
    const scale = W / canvas.getBoundingClientRect().width / ZOOMS[zoomIdx];
    cx = Math.min(size, Math.max(0, cx - (e.clientX - last.x) * scale));
    cy = Math.min(size, Math.max(0, cy - (e.clientY - last.y) * scale));
    draw();
  });
  const lift = (e) => fingers.delete(e.pointerId);
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  document.getElementById('og-back').addEventListener('click', back);
  document.getElementById('og-ok').addEventListener('click', () => zoom(1));
  session.activeCleanup = () => window.removeEventListener('keydown', onKey);
  draw();
}

// Opens the map or journal from the dungeon view with N and J (M stays the minimap size). Returns the
// function that stops listening. Does nothing while Original is on.
export function bindExtraKeys(openJournal) {
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isOriginal()) return;
    const key = String(e.key).toLowerCase();
    if (key === 'n') { e.preventDefault(); showMap(); } else if (key === 'j') { e.preventDefault(); openJournal(); }
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
