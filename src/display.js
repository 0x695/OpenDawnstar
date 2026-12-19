// Display options (Phase 2): automatic scaling of the phone screen and the 3D
// view, text size, and colour-blind palettes. All of it is off while Original
// is on; the CSS in css/display.css only applies under body.disp-on.
import { getSetting, setSetting, onSettingChange, registerSettingsEntries } from './settings.js';
import { isOriginal } from './save.js';
import { showMenu } from './screens/ui.js';

const PHONE_W = 176;
const PHONE_H = 208;

export const SCALES = ['auto', '1x', '2x', '3x', 'fill'];
export const SCALE_LABELS = { auto: 'Auto', '1x': '1x', '2x': '2x', '3x': '3x', fill: 'Fill' };
export const TEXT_SIZES = { small: 0.9, normal: 1, large: 1.12 };
export const TEXT_LABELS = { small: 'Small', normal: 'Normal', large: 'Large' };
export const PALETTES = ['off', 'deuteranopia', 'protanopia', 'tritanopia'];
export const PALETTE_LABELS = {
  off: 'Off', deuteranopia: 'Deuteranopia', protanopia: 'Protanopia', tritanopia: 'Tritanopia',
};

// HUD bar colours: the yellow back, then health, magicka, fatigue. The off row
// is what the original draws. Reds and greens are moved apart in lightness and
// blue content for the first two; for tritanopia the yellow back (which blends
// with the greenish blue) is replaced by white and the blue bar by black.
export const HUD_COLORS = {
  off: { back: '#ff0', hp: '#f00', mag: '#0f0', fat: '#00f' },
  deuteranopia: { back: '#ff0', hp: '#d55e00', mag: '#00a67a', fat: '#0b2c8f' },
  protanopia: { back: '#ff0', hp: '#b04800', mag: '#00a67a', fat: '#0b2c8f' },
  tritanopia: { back: '#fff', hp: '#f00', mag: '#0b0', fat: '#000' },
};

// px per phone pixel. mode: a SCALES entry. Auto and the Nx modes never exceed
// what fits the window; Auto and the fixed sizes land on whole device pixels
// once there is room for 2x, so the pixel art stays crisp.
export function computeScale({ width, height, dpr = 1, mode = 'auto', w = PHONE_W, h = PHONE_H, pad = 0, reserve = 0 }) {
  const fit = Math.max(0.2, Math.min((width - pad) / w, (height - reserve) / h));
  if (mode === 'fill') return fit;
  const snap = (v) => (v >= 2 ? Math.floor(v * dpr) / dpr : v);
  const fixed = { '1x': 1, '2x': 2, '3x': 3 }[mode];
  if (fixed) return Math.min(fixed, fit);
  return snap(fit);
}

export function textMultiplier(size) {
  return TEXT_SIZES[size] ?? 1;
}

export function hudColors(palette) {
  return HUD_COLORS[palette] ?? HUD_COLORS.off;
}

function active() {
  return !isOriginal();
}

// The colours the first-person view uses for its status bars right now.
export function currentHudColors() {
  return hudColors(active() ? getSetting('colorBlind', 'off') : 'off');
}

function apply() {
  if (typeof document === 'undefined' || !document.body) return;
  const body = document.body;
  const root = document.documentElement;
  const on = active();
  body.classList.toggle('disp-on', on);
  for (const p of PALETTES) body.classList.toggle(`disp-cb-${p}`, on && getSetting('colorBlind', 'off') === p);
  if (!on) {
    for (const v of ['--disp-u', '--disp-fp-w', '--disp-text']) root.style.removeProperty(v);
    return;
  }
  if (typeof window.innerWidth !== 'number') return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  const mode = getSetting('scale', 'auto');
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const u = computeScale({ width, height, dpr, mode });
  // The 3D view shares its page with a title, key help, the touch pad and the
  // buttons, so it leaves room for them; the pad is bigger on touch screens.
  const fp = computeScale({ width, height, dpr, mode, pad: 44, reserve: coarse ? 420 : 300 });
  root.style.setProperty('--disp-u', `${u}px`);
  root.style.setProperty('--disp-fp-w', `${Math.round(PHONE_W * fp)}px`);
  root.style.setProperty('--disp-text', String(textMultiplier(getSetting('textSize', 'normal'))));
}

function cycle(list, value) {
  return list[(list.indexOf(value) + 1) % list.length];
}

function showDisplay(back, selected = 'scale') {
  const scale = getSetting('scale', 'auto');
  const size = getSetting('textSize', 'normal');
  const palette = getSetting('colorBlind', 'off');
  const redo = (id) => () => showDisplay(back, id);
  showMenu({
    title: 'Display',
    prompt: 'Scale changes the size of the screen; text size and palette change how it reads.',
    entries: [
      {
        id: 'scale', label: `Scale: ${SCALE_LABELS[scale]}`,
        onSelect: () => { setSetting('scale', cycle(SCALES, scale)); redo('scale')(); },
      },
      {
        id: 'text', label: `Text size: ${TEXT_LABELS[size]}`,
        onSelect: () => { setSetting('textSize', cycle(Object.keys(TEXT_SIZES), size)); redo('text')(); },
      },
      {
        id: 'palette', label: `Colours: ${PALETTE_LABELS[palette]}`,
        onSelect: () => { setSetting('colorBlind', cycle(PALETTES, palette)); redo('palette')(); },
      },
    ],
    selected: Math.max(0, ['scale', 'text', 'palette'].indexOf(selected)),
    back,
    backLabel: 'Back',
  });
}

registerSettingsEntries(({ back }) => [{
  id: 'display',
  label: 'Display',
  onSelect: () => showDisplay(back('display')),
}]);

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('resize', apply);
  onSettingChange(apply);
  // The Original switch has no event; screens are redrawn when it changes.
  const watch = () => {
    const app = document.getElementById('app');
    if (app && typeof MutationObserver !== 'undefined') new MutationObserver(apply).observe(app, { childList: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { watch(); apply(); });
  else { watch(); apply(); }
}
