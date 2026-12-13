// First-person corridor-view renderer, faithfully using the original
// game's own perspective lookup tables (verbatim from e.java, sourced via
// jet082/TES-Mobile-Decomp-Python-Port's canvas.py) and the real
// wallsr.png/wallsi.png/floor3.png/panel.png sprites extracted from the
// jar. This replaces the flat-color placeholder from dungeonView.js.
//
// What stands in view (monsters, chests and people at three distances, and the
// NPC portrait) comes from sim/visibility.js; this file only blits it.

// entry = [wallType, subIdx, dx, depth]; first match (nearest depth) wins.
const WALL_TABLE = [
  [[12, 0, 0, 1], [11, 0, -1, 1], [12, 1, -1, 2], [12, 2, -1, 3], [11, 2, -2, 3], [12, 3, -2, 4]],
  [[12, 0, 0, 1], [12, 1, 0, 2], [11, 1, -1, 2], [12, 2, -1, 3], [12, 3, -1, 4], [12, 3, -1, 4]],
  [[12, 0, 0, 1], [12, 1, 0, 2], [12, 2, 0, 3], [11, 2, -1, 3], [12, 3, -1, 4], [12, 3, -1, 4]],
  [[12, 0, 0, 1], [12, 1, 0, 2], [12, 2, 0, 3], [12, 3, 0, 4], [11, 3, -1, 4], [11, 3, -1, 4]],
  [[12, 0, 0, 1], [12, 1, 0, 2], [12, 2, 0, 3], [12, 3, 0, 4], [12, 3, 0, 4], [12, 3, 0, 4]],
];
const STRIP_X = [0, 0, 36, 72, 90, 108, 126, 144, 158, 176, 194, 212];

import { MONSTER_O_FILES, blitFrame, loadMonsterSprites } from './monsterSprites.js';
import { actionKeys, bindControls } from './controls.js';
import { readiedSpell } from './sim/step.js';
import { computeVisibility } from './sim/visibility.js';
import { effectiveFatigue, effectiveHp, effectiveMagicka, isBlind, isThirsting } from './sim/effects.js';
import {
  CAMP_LEVEL, WALL, MONSTER, BAG, PORTAL, CHEST, NPC, GATE, levelName, viewFlags,
} from './sim/world.js';

const VIEW_W = 180;   // 10 columns x 18px
const VIEW_H = 176;   // matches wallsr.png/wallsi.png height
const PANEL_H = 52;   // matches panel.png height
const CANVAS_H = VIEW_H + PANEL_H;
const CEILING_H = 56; // how far down the floor art's ceiling and horizon reach

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Object images besides the monsters' own.
const OBJECT_FILES = [
  'chestnearclosed', 'chestmidclosed', 'chestfarclosed', 'baglarge', 'bagmid', 'bagsmall',
];

// Loaded once and kept, so remounting the view draws at once.
// sprites: by the file name sim/visibility.js asks for.
const art = { sprites: {} };
let artLoading = null;
function loadArt() {
  artLoading ??= Promise.all([
    ...['wallsR:wallsr', 'wallsI:wallsi', 'floor:floor3', 'floorIce:floorIce', 'panel:panel',
      'gate:gate', 'icons:icons'].map(async (entry) => {
      const [key, file] = entry.split(':');
      art[key] = await loadImage(`assets/img/${file}.png`);
    }),
    loadMonsterSprites().then((images) => {
      MONSTER_O_FILES.forEach((file, i) => { art.sprites[file] = images[i]; });
    }),
    ...OBJECT_FILES.map(async (file) => {
      art.sprites[`${file}.png`] = await loadImage(`assets/img/${file}.png`);
    }),
  ]);
  return artLoading;
}

// Effect icons: frame of icons.png, and x, y, x spread, y spread.
const FLASHES = {
  monsterHit: [6, 40, 50, 30, 20],
  spellHit: [8, 40, 50, 30, 22],
  selfSpell: [7, 50, 80, 2, 2],
};

// opts: world, getPos, sim, request(requests), onLeave, onOptions.
// Mounting is synchronous; the art is drawn when it arrives. Returns
// { draw(flashes), destroy() }.
export function mountFirstPersonView(container, opts) {
  const { world, getPos, sim, request, onLeave, onOptions } = opts;
  const playerStats = sim.player;
  container.innerHTML = `
    <div class="screen">
      <h1 id="fp-title"></h1>
      <p class="sub" style="opacity:.65">Up/Down or W/S move, Left/Right or A/D turn, Q/E or 4/6 strafe. Space acts on what's ahead, 1 attacks, 3 or F casts, 5 or R changes spell, 0 or C camps, M resizes the minimap, O opens options.</p>
      <canvas id="fp-canvas" width="${VIEW_W}" height="${CANVAS_H}"
        style="width:100%;max-width:360px;image-rendering:pixelated;border:1px solid #4a3c28;display:block;margin:0 auto;background:#000;"></canvas>
      <div class="hud-line" id="fp-spell"></div>
      <div class="touch-pad">
        <button class="touch-btn small" id="tp-cast" aria-label="Cast spell">Cast</button>
        <button class="touch-btn" id="tp-fwd" aria-label="Forward">\u2191</button>
        <button class="touch-btn small" id="tp-cycle" aria-label="Next spell">Spell</button>
        <button class="touch-btn" id="tp-left" aria-label="Turn left">\u21b6</button>
        <button class="touch-btn" id="tp-act" aria-label="Attack or use">\u2022</button>
        <button class="touch-btn" id="tp-right" aria-label="Turn right">\u21b7</button>
        <button class="touch-btn" id="tp-sleft" aria-label="Strafe left">\u21e0</button>
        <button class="touch-btn" id="tp-back" aria-label="Back">\u2193</button>
        <button class="touch-btn" id="tp-sright" aria-label="Strafe right">\u21e2</button>
      </div>
      <div class="btn-row"><button class="btn secondary" id="fp-leave">Leave</button><button class="btn secondary" id="view-toggle">Map View</button><button class="btn secondary" id="radar-size">Minimap Size</button><button class="btn secondary" id="fp-camp">Camp</button><button class="btn secondary" id="fp-options">Options</button></div>
    </div>
  `;

  const canvas = container.querySelector('#fp-canvas');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  let player = getPos();
  let destroyed = false;

  // Flags at view coordinates, which may lie across a level border.
  const cellAt = (x, y) => viewFlags(world, player.level, x, y);

  function seeTile(dx, depth) {
    const [x, y] = aheadCoords(dx, depth);
    return cellAt(x, y);
  }

  function aheadCoords(dx, depth) {
    let x, y;
    if (player.facing === 1 || player.facing === 3) {
      const mul = player.facing === 1 ? 1 : -1;
      y = player.y - depth * mul;
      x = player.x + dx * mul;
    } else {
      const mul = player.facing === 2 ? 1 : -1;
      x = player.x + depth * mul;
      y = player.y + dx * mul;
    }
    return [x, y];
  }

  function stripIndex(wallType, subIdx, side) {
    if (wallType === 12) return subIdx;
    return side === -1 ? 8 + subIdx : 7 - subIdx;
  }

  // alternating-strip state, reset each frame (mirrors e.java's aq/u fields)
  let wallAq = false;
  let wallU = false;

  function blitWallSlice(stripIdx, dstX, img, dstY = 0) {
    if (stripIdx < 0 || stripIdx >= STRIP_X.length) return;
    const srcOff = STRIP_X[stripIdx];
    let extra = 0;
    if (stripIdx === 0 || stripIdx === 1) {
      wallU = false;
      if (wallAq) { wallAq = false; extra = -18; } else { wallAq = true; }
    } else {
      wallAq = false;
      if (stripIdx === 2) {
        if (wallU) { wallU = false; extra = -18; } else { wallU = true; }
      }
    }
    if (!img) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(dstX, 0, 18, VIEW_H);
    ctx.clip();
    ctx.drawImage(img, dstX - srcOff + extra, dstY);
    ctx.restore();
  }

  function drawWallColumn(tableCol, dstX, side) {
    for (const [wallType, subIdx, dxRaw, depth] of WALL_TABLE[tableCol]) {
      const dx = side === -1 ? dxRaw : -dxRaw;
      const cell = seeTile(dx, depth);
      if (cell & WALL) {
        const walls = player.level === CAMP_LEVEL ? art.wallsR : art.wallsI;
        blitWallSlice(stripIndex(wallType, subIdx, side), dstX, walls);
        return;
      }
      if (cell & GATE) {
        blitWallSlice(stripIndex(wallType, subIdx, side), dstX, art.gate, 8);
        return;
      }
    }
  }

  function draw(flashes = []) {
    if (destroyed) return;
    player = getPos();
    container.querySelector('#fp-title').textContent = levelName(player.level);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, VIEW_W, CANVAS_H);

    if (sim.camp.mode) {
      drawCamping();
      return;
    }

    // Blind: no walls, floor, minimap or compass.
    const blind = isBlind(playerStats);
    if (!blind) drawScenery();

    const { bags } = world.level(player.level);
    const { sprites } = computeVisibility(world, player, { bags, acrossBorders: true });
    for (const s of sprites) blitFrame(ctx, art.sprites[s.image], s.frame, s.frames, s.x, s.y);

    if (art.panel) {
      ctx.drawImage(art.panel, 0, VIEW_H);
    } else {
      ctx.fillStyle = '#cccccc';
      ctx.fillRect(0, VIEW_H, VIEW_W, PANEL_H);
    }

    drawStatsBars();
    if (!blind) drawRadar();
    drawPopup();
    flashes.forEach(drawFlash);
    drawSpellLine();
  }

  function drawScenery() {
    const floorImg = player.level === CAMP_LEVEL ? art.floor : art.floorIce;
    if (floorImg) {
      for (let i = 0; i < 5; i++) ctx.drawImage(floorImg, i * 36, 0);
    }
    // Troll Thirst turns the ceiling red.
    if (isThirsting(playerStats)) {
      ctx.fillStyle = '#a00';
      ctx.fillRect(0, 0, VIEW_W, CEILING_H);
    }

    wallAq = false;
    wallU = false;
    for (let col = 0; col < 5; col++) drawWallColumn(col, col * 18, -1);
    for (let col = 5; col < 10; col++) drawWallColumn(9 - col, col * 18, 1);
  }

  function drawCamping() {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CAMPING', VIEW_W / 2, CANVAS_H / 2);
    ctx.textAlign = 'left';
  }

  function drawFlash(name) {
    const [frame, x, y, dx, dy] = FLASHES[name];
    if (!art.icons) return;
    ctx.drawImage(art.icons, frame * 30, 0, 30, 24,
      x + Math.floor(Math.random() * dx), y + Math.floor(Math.random() * dy), 30, 24);
  }

  function drawSpellLine() {
    const id = readiedSpell(playerStats);
    const spell = id && world.data.spells[id - 1];
    container.querySelector('#fp-spell').textContent = spell ? `Ready: ${spell.name} (${spell.e} MP)` : '';
  }

  // Two lines of up to 69 px, as the original wraps them.
  function wrap(words) {
    const lines = [''];
    for (const word of words) {
      const joined = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (!lines.at(-1) || ctx.measureText(joined).width <= 69) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    return lines.slice(0, 2);
  }

  function drawPopup() {
    const { lines } = sim.popup;
    if (!lines) return;
    ctx.font = '8px sans-serif';
    const [first, second] = lines;
    const shown = second ? [first, second] : wrap(first.split(' '));
    ctx.fillStyle = '#C79967';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(96, 118, 75, 35, 5);
    else ctx.rect(96, 118, 75, 35);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.textBaseline = 'top';
    shown.forEach((line, i) => ctx.fillText(line, 100, 124 + i * 12, 69));
    ctx.textBaseline = 'alphabetic';
  }

  const DIR_LETTERS = { 1: 'N', 2: 'E', 3: 'S', 4: 'W' };
  const RADAR_SIZES = [5, 7, 9];
  let radarSizeIdx = (() => {
    const saved = Number(localStorage.getItem('dawnstar_radar_size_idx'));
    return RADAR_SIZES.includes(RADAR_SIZES[saved]) ? saved : 1; // default 7x7
  })();
  function cycleRadarSize() {
    radarSizeIdx = (radarSizeIdx + 1) % RADAR_SIZES.length;
    localStorage.setItem('dawnstar_radar_size_idx', String(radarSizeIdx));
    draw();
  }

  // Always-visible FOV radar, top-left. Port of e.p()/e.a() via
  // dungeon.vision_grid — facing-relative sampling, exact pixel spec
  // (10,20 origin, 3px cells, 1px pad) and color legend from canvas.py.
  // Grid size itself (originally fixed at 7x7) is adjustable here via
  // cycleRadarSize() — not part of the original, added per request.
  function visionCell(col, row, size) {
    const half = Math.floor(size / 2);
    const c = col - half, r = row - half;
    let sx, sy;
    if (player.facing === 1) { sx = player.x + c; sy = player.y + r; }
    else if (player.facing === 3) { sx = player.x - c; sy = player.y - r; }
    else if (player.facing === 2) { sx = player.x - r; sy = player.y + c; }
    else { sx = player.x + r; sy = player.y - c; }
    return cellAt(sx, sy);
  }

  function drawRadar() {
    const SIZE = RADAR_SIZES[radarSizeIdx], CELL = 3, PAD = 1;
    const ox = 10, oy = 20;
    const total = PAD + SIZE * CELL;

    ctx.fillStyle = '#fff';
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(DIR_LETTERS[player.facing] || 'N', ox + total / 2, oy - 4);
    ctx.textAlign = 'left'; // reset for any other text drawn elsewhere this frame

    ctx.fillStyle = '#000';
    ctx.fillRect(ox, oy, total + 1, total + 1);
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(ox + 0.5, oy + 0.5, total, total);

    const half = Math.floor(SIZE / 2);
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        const px = ox + PAD + col * CELL;
        const py = oy + PAD + row * CELL;
        if (row === half && col === half) {
          ctx.fillStyle = '#0f0'; // player
        } else {
          const cell = visionCell(col, row, SIZE);
          if (cell & WALL) ctx.fillStyle = '#000';
          else if (cell & MONSTER) ctx.fillStyle = '#f00';
          else if (cell & (CHEST | BAG)) ctx.fillStyle = '#00f';
          else if (cell & NPC) ctx.fillStyle = '#0ff';
          else if (cell & PORTAL) ctx.fillStyle = '#c0f';
          else ctx.fillStyle = '#fff'; // open floor
        }
        ctx.fillRect(px, py, CELL, CELL);
      }
    }
  }

  // Exact pixel spec from canvas.py's _draw_stats_bars: yellow 40x7
  // background rects at y=130/138/146, colored fills inset by 1px, width
  // scaled to current/max out of a 38px bar.
  function drawStatsBars() {
    ctx.fillStyle = '#ff0';
    ctx.fillRect(5, 130, 40, 7);
    ctx.fillRect(5, 138, 40, 7);
    ctx.fillRect(5, 146, 40, 7);

    const bar = (value, max, y, color) => {
      if (max <= 0) return;
      ctx.fillStyle = color;
      ctx.fillRect(6, y, Math.max(0, Math.min(38, Math.floor((value * 38) / max))), 5);
    };
    bar(effectiveHp(playerStats), playerStats.maxHp, 131, '#f00');
    bar(effectiveMagicka(playerStats), playerStats.maxMagicka, 139, '#0f0');
    bar(effectiveFatigue(playerStats), playerStats.maxFatigue, 147, '#00f');
  }

  const move = (kind) => () => request({ move: kind });
  const forward = move('forward');
  const back = move('back');
  const left = move('turnLeft');
  const right = move('turnRight');
  const strafeLeft = move('strafeLeft');
  const strafeRight = move('strafeRight');
  const actions = actionKeys({ request, onOptions });

  const unbind = bindControls(container, {
    ...actions,
    arrowup: forward, w: forward, 2: forward,
    arrowdown: back, s: back, 8: back,
    arrowleft: left, a: left,
    arrowright: right, d: right,
    q: strafeLeft, 4: strafeLeft,
    e: strafeRight, 6: strafeRight,
    '*': cycleRadarSize, m: cycleRadarSize,
  }, {
    'tp-fwd': forward,
    'tp-back': back,
    'tp-left': left,
    'tp-right': right,
    'tp-sleft': strafeLeft,
    'tp-sright': strafeRight,
    'tp-act': actions[' '],
    'tp-cast': actions[3],
    'tp-cycle': actions[5],
    'fp-leave': () => onLeave && onLeave(),
    'radar-size': cycleRadarSize,
    'fp-options': actions.o,
    'fp-camp': actions[0],
  });

  draw();
  loadArt().then(() => draw());
  return {
    draw,
    destroy() {
      destroyed = true;
      unbind();
    },
  };
}
