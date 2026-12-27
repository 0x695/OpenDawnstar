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

import { bindPadButton, clearOnLeave, createRepeater } from './hold.js';
import { isTouchUi } from './platform.js';
import { clockIntervalMs, gameSpeed } from './realtime.js';
import { MONSTER_O_FILES, blitFrame, loadMonsterSprites } from './monsterSprites.js';
import { actionHandlers, bindControls, bindSwipe, getBindings, keyMap, keyName } from './controls.js';
import { readiedSpell } from './sim/step.js';
import { computeVisibility } from './sim/visibility.js';
import { currentHudColors } from './display.js';
import { effectiveFatigue, effectiveHp, effectiveMagicka, isBlind, isThirsting } from './sim/effects.js';
import {
  CAMP_LEVEL, WALL, MONSTER, BAG, PORTAL, CHEST, NPC, GATE, levelName, lookAhead, viewFlags,
} from './sim/world.js';

// The original's screen. The panel lies over the bottom of the view.
const SCREEN_W = 176;
const SCREEN_H = 208;
const PANEL_Y = 156;
// Canvas pixels per screen pixel, so popup text stays readable when enlarged.
const SCALE = 2;

// Command icons: frames of icons.png.
const ICON_NAMES = ['Attack', 'Cast spell', 'Next spell', 'Options', 'Use', 'Camp'];
const DEFAULT_HELP = "Up/Down or W/S move, Left/Right or A/D turn, Q/E or 4/6 strafe. Space acts on what's ahead, 1 attacks, 3 or F casts, 5 or R changes spell, 0 or C camps, * or M zooms the map, O opens options.";
// The same line, from the keys the player has bound (Original off).
function customHelp() {
  const b = getBindings();
  const k = (id) => b[id].map(keyName).join('/');
  return `${k('forward')}/${k('back')} move, ${k('left')}/${k('right')} turn, ${k('strafeLeft')}/${k('strafeRight')} strafe. ${k('act')} acts on what's ahead, ${k('attack')} attacks, ${k('cast')} casts, ${k('cycle')} changes spell, ${k('camp')} camps, ${k('map')} resizes the minimap, ${k('options')} opens options. N opens the map, J the journal, P pauses.`;
}
const ICON_ACTIONS = ['attack', 'cast', 'cycle', 'options', 'interact', 'camp'];
const iconKey = (i) => keyName(getBindings()[ICON_ACTIONS[i]][0]);
const ICON_HINTS = ['Strike what is ahead', 'Cast the chosen spell', 'Choose the next spell', 'Open the options menu', 'Open, talk or use what is ahead', 'Make camp to rest'];
const ICON_X = [13, 53, 93, 133];
// The four icons by what is ahead: nothing, a monster, a chest or a person.
const PANELS = [[1, 2, 3, 5], [0, 1, 2, 3], [1, 2, 3, 4]];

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
export function loadArt() {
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

// The original's '*' map: small, or zoomed out to the wider one. Not saved, as
// in the original.
let zoomedOut = false;

// opts: world, getPos, sim, request(requests), onLeave, onOptions, original.
// onLeave: null for no Leave button. original: show nothing this port added.
// Mounting is synchronous; the art is drawn when it arrives. Returns
// { draw(flashes), destroy() }.
export function mountFirstPersonView(container, opts) {
  const { world, getPos, sim, request, onLeave, onOptions, original } = opts;
  const extra = (html) => (original ? '' : html);
  // Touch layouts size the view by the room left for it (css/touch.css), and
  // name no keys.
  const touch = isTouchUi();
  const keyHint = (i) => (touch ? '' : ` (${iconKey(i)})`);
  const playerStats = sim.player;
  container.innerHTML = `
    <div class="screen">
      ${extra('<h1 id="fp-title"></h1>')}
      ${touch ? '' : `<p class="sub" style="opacity:.65">${original ? DEFAULT_HELP : customHelp()}</p>`}
      ${touch ? '<div class="fp-slot">' : ''}<div class="fp-screen">
        <canvas id="fp-canvas" width="${SCREEN_W * SCALE}" height="${SCREEN_H * SCALE}"></canvas>
        ${ICON_X.map((x, i) => `<button class="fp-icon" id="fp-icon-${i}" tabindex="-1"
          style="left:${((x - 5) / SCREEN_W) * 100}%"></button>`).join('')}
      </div>${touch ? '</div>' : ''}
      ${extra('<div class="hud-line" id="fp-spell"></div>')}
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
      <div class="btn-row">${onLeave ? '<button class="btn secondary" id="fp-leave">Leave</button>' : ''}${extra('<button class="btn secondary" id="view-toggle">Map View</button>')}<button class="btn secondary" id="radar-size">${original ? 'Map Zoom' : 'Minimap Size'}</button><button class="btn secondary" id="fp-camp">Camp</button><button class="btn secondary" id="fp-options">Options</button>${touch ? extra('<button class="btn secondary" data-pause>Pause</button>') : ''}</div>
    </div>
  `;

  const canvas = container.querySelector('#fp-canvas');
  const ctx = canvas.getContext('2d');
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const iconButtons = ICON_X.map((_, i) => container.querySelector(`#fp-icon-${i}`));
  let panel = PANELS[0]; // the icons shown now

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
    ctx.rect(dstX, 0, 18, SCREEN_H);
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
    if (!original) container.querySelector('#fp-title').textContent = levelName(player.level);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    for (const button of iconButtons) button.hidden = Boolean(sim.camp.mode);
    if (sim.camp.mode) {
      drawCamping();
      return;
    }

    // Blind: no walls, floor, minimap or compass.
    const blind = isBlind(playerStats);
    if (!blind) drawScenery();

    const { bags } = world.level(player.level);
    const { sprites, seenMonsters } = computeVisibility(world, player, { bags, acrossBorders: true });
    for (const m of seenMonsters) m.seen = true; // the minimap shows only these
    for (const s of sprites) blitFrame(ctx, art.sprites[s.image], s.frame, s.frames, s.x, s.y);

    drawStatsBars();
    drawPanel();
    drawPopup();
    flashes.forEach(drawFlash);
    if (!blind) drawRadar();
    if (!original) drawSpellLine();
  }

  function drawIcon(frame, x, y) {
    if (art.icons) ctx.drawImage(art.icons, frame * 30, 0, 30, 24, x, y, 30, 24);
  }

  // The bottom panel: four commands that change with what is straight ahead,
  // each with its key.
  function drawPanel() {
    if (art.panel) ctx.drawImage(art.panel, 0, PANEL_Y);
    const { monster, chest, npc } = lookAhead(world, player);
    panel = PANELS[monster ? 1 : chest || npc ? 2 : 0];
    ctx.font = '11px sans-serif';
    ctx.textBaseline = 'top';
    panel.forEach((icon, i) => {
      drawIcon(icon, ICON_X[i], 164);
      if (!touch) {
        ctx.fillStyle = '#000';
        ctx.fillText(iconKey(icon), ICON_X[i] + 13, 191);
        ctx.fillStyle = '#fff';
        ctx.fillText(iconKey(icon), ICON_X[i] + 12, 190);
      }
      const label = `${ICON_NAMES[icon]}${keyHint(icon)}`;
      if (iconButtons[i].getAttribute('aria-label') !== label) {
        iconButtons[i].setAttribute('aria-label', label);
        iconButtons[i].title = label;
      }
    });
    ctx.textBaseline = 'alphabetic';
  }

  function drawScenery() {
    const floorImg = player.level === CAMP_LEVEL ? art.floor : art.floorIce;
    if (floorImg) {
      for (let i = 0; i < 5; i++) ctx.drawImage(floorImg, i * 36, 0);
    }
    // Troll Thirst turns everything behind the walls red.
    if (isThirsting(playerStats)) {
      ctx.fillStyle = '#a00000';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    wallAq = false;
    wallU = false;
    for (let col = 0; col < 5; col++) drawWallColumn(col, col * 18, -1);
    for (let col = 5; col < 10; col++) drawWallColumn(9 - col, col * 18, 1);
  }

  function drawCamping() {
    ctx.fillStyle = '#fff';
    ctx.font = 'italic 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CAMPING', SCREEN_W / 2, SCREEN_H / 2 - 3);
    ctx.textAlign = 'left';
  }

  function drawFlash(name) {
    const [frame, x, y, dx, dy] = FLASHES[name];
    drawIcon(frame, x + Math.floor(Math.random() * dx), y + Math.floor(Math.random() * dy));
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
    ctx.font = '12px sans-serif';
    const [first, second] = lines;
    const shown = second ? [first, second] : wrap(first.split(' '));
    ctx.fillStyle = '#C79967';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(96, 118, 75, 35, 2.5);
    else ctx.rect(96, 118, 75, 35);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.textBaseline = 'top';
    shown.forEach((line, i) => ctx.fillText(line, 100, 122 + i * 12, 69));
    ctx.textBaseline = 'alphabetic';
  }

  const DIR_LETTERS = { 1: 'N', 2: 'E', 3: 'S', 4: 'W' };
  const RADAR_SIZES = [5, 7, 9];
  const DEFAULT_SIZE = 1; // 7x7
  let radarSizeIdx = (() => {
    const saved = Number(localStorage.getItem('dawnstar_radar_size_idx'));
    return RADAR_SIZES.includes(RADAR_SIZES[saved]) ? saved : DEFAULT_SIZE;
  })();
  function cycleRadarSize() {
    if (original) {
      zoomedOut = !zoomedOut;
      draw();
      return;
    }
    radarSizeIdx = (radarSizeIdx + 1) % RADAR_SIZES.length;
    localStorage.setItem('dawnstar_radar_size_idx', String(radarSizeIdx));
    draw();
  }

  // Always-visible FOV radar, top-left. Port of e.p()/e.a() via
  // dungeon.vision_grid — facing-relative sampling, exact pixel spec
  // (10,20 origin, 3px cells, 1px pad) and color legend from canvas.py.
  // The original has two: 7x7 in 3px cells, and 17x17 in 5px cells. With
  // Original off, cycleRadarSize() picks 5, 7 or 9 in 3px cells instead.
  function visionCell(col, row, size) {
    const half = Math.floor(size / 2);
    const c = col - half, r = row - half;
    let sx, sy;
    if (player.facing === 1) { sx = player.x + c; sy = player.y + r; }
    else if (player.facing === 3) { sx = player.x - c; sy = player.y - r; }
    else if (player.facing === 2) { sx = player.x - r; sy = player.y + c; }
    else { sx = player.x + r; sy = player.y - c; }
    const cell = cellAt(sx, sy);
    if (!(cell & MONSTER)) return cell;
    const seen = world.level(player.level).monsters.some((m) => m.alive && m.seen && m.x === sx && m.y === sy);
    return seen ? cell : cell & ~MONSTER;
  }

  function drawRadar() {
    const wide = original && zoomedOut;
    const SIZE = wide ? 17 : original ? 7 : RADAR_SIZES[radarSizeIdx];
    const CELL = wide ? 5 : 3;
    const PAD = wide ? 2 : 1;
    const [ox, oy] = wide ? [15, 25] : [10, 20];
    const total = PAD + SIZE * CELL;

    ctx.fillStyle = '#fff';
    ctx.font = '11px sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(DIR_LETTERS[player.facing] || 'N', wide ? 58 : 16, 9);
    ctx.textBaseline = 'alphabetic';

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
          else if (cell & NPC) ctx.fillStyle = '#00f';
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
    const hud = currentHudColors();
    ctx.fillStyle = hud.back;
    ctx.fillRect(5, 130, 40, 7);
    ctx.fillRect(5, 138, 40, 7);
    ctx.fillRect(5, 146, 40, 7);

    const bar = (value, max, y, color) => {
      if (max <= 0) return;
      ctx.fillStyle = color;
      ctx.fillRect(6, y, Math.max(0, Math.min(38, Math.floor((value * 38) / max))), 5);
    };
    bar(effectiveHp(playerStats), playerStats.maxHp, 131, hud.hp);
    bar(effectiveMagicka(playerStats), playerStats.maxMagicka, 139, hud.mag);
    bar(effectiveFatigue(playerStats), playerStats.maxFatigue, 147, hud.fat);
  }

  const move = (kind) => () => request({ move: kind });
  const forward = move('forward');
  const back = move('back');
  const left = move('turnLeft');
  const right = move('turnRight');
  const strafeLeft = move('strafeLeft');
  const strafeRight = move('strafeRight');
  const actions = actionHandlers({ request, onOptions });

  // Tapping an icon on the panel does what it shows.
  const iconActions = [actions.attack, actions.cast, actions.cycle, actions.options, actions.interact, actions.camp];
  const iconTaps = Object.fromEntries(
    ICON_X.map((_, i) => [`fp-icon-${i}`, () => iconActions[panel[i]]()]),
  );

  // Tap and hold an icon for a short hint (an extra, so not with Original on).
  // The release after a hold does not trigger the icon.
  if (!original) {
    const tip = document.createElement('div');
    tip.className = 'fp-tip';
    tip.hidden = true;
    tip.setAttribute('role', 'status');
    container.querySelector('.fp-screen').appendChild(tip);
    iconButtons.forEach((button, i) => {
      let timer = 0;
      let held = false;
      const stop = () => { clearTimeout(timer); tip.hidden = true; };
      button.addEventListener('pointerdown', () => {
        held = false;
        timer = setTimeout(() => {
          held = true;
          tip.textContent = `${ICON_NAMES[panel[i]]}${keyHint(panel[i])}: ${ICON_HINTS[panel[i]]}`;
          tip.hidden = false;
        }, 450);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((name) => button.addEventListener(name, stop));
      button.addEventListener('click', (event) => {
        if (held) { held = false; event.stopImmediatePropagation(); event.preventDefault(); }
      }, true);
    });
  }

  const unbindKeys = bindControls(container, keyMap({
    ...actions,
    forward, back, left, right, strafeLeft, strafeRight,
    map: cycleRadarSize,
  }), {
    ...iconTaps,
    'fp-leave': onLeave,
    'radar-size': cycleRadarSize,
    'fp-options': actions.options,
    'fp-camp': actions.camp,
  });
  // The pad: holding a movement button repeats it (hold.js).
  const repeater = createRepeater();
  for (const [id, kind] of [
    ['tp-fwd', 'forward'], ['tp-back', 'back'], ['tp-left', 'turnLeft'], ['tp-right', 'turnRight'],
    ['tp-sleft', 'strafeLeft'], ['tp-sright', 'strafeRight'],
  ]) {
    bindPadButton(container.querySelector(`#${id}`), move(kind), { repeater, move: kind });
  }
  for (const [id, handler] of [['tp-act', actions.act], ['tp-cast', actions.cast], ['tp-cycle', actions.cycle]]) {
    bindPadButton(container.querySelector(`#${id}`), handler);
  }
  const unbindHold = clearOnLeave(repeater);
  // Swipe up to walk, left or right to turn, down to step back; tap to act.
  const unbindSwipe = bindSwipe(canvas, {
    up: forward, down: back, left, right, tap: actions.act,
  });
  const unbind = () => { unbindKeys(); unbindSwipe(); unbindHold(); };

  draw();
  loadArt().then(() => draw());
  return {
    draw,
    // Before each game tick: the movement still held, if any.
    tick() {
      if (sim.camp.mode) return;
      const held = repeater.due(clockIntervalMs(gameSpeed(), original));
      if (held !== null) request({ move: held });
    },
    destroy() {
      destroyed = true;
      unbind();
    },
  };
}
