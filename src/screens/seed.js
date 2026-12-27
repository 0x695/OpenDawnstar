// Custom dungeon (Phase 2 extra): type a number seed and a depth, then browse
// the dungeon that seed generates. Reached from Browse Dungeons, so only with
// Original off. Nothing played there is saved (play.js: enterCustomDungeon).
import { sfx } from '../audio.js';
import { session } from '../session.js';
import { LAST_LEVEL, levelName } from '../sim/world.js';
import { enterCustomDungeon } from '../play.js';
import { escapeHtml, renderPhone, showPopup } from './ui.js';
import { isTouchUi } from '../platform.js';

export const MAX_SEED_DIGITS = 9;

// Digits only, no more than MAX_SEED_DIGITS. Returns the seed number or null.
export function parseSeed(text) {
  if (!/^\d{1,9}$/.test(String(text))) return null;
  return Number(text);
}

let badgeTimer = null;
// A reminder on top of the game for as long as a custom dungeon runs.
function showBadge() {
  if (badgeTimer || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.id = 'seed-badge';
  el.style.cssText = 'position:fixed;right:4px;bottom:4px;z-index:9998;background:#600;color:#fff;'
    + 'font:bold 12px sans-serif;padding:3px 8px;border-radius:3px;pointer-events:none';
  document.body.appendChild(el);
  const tick = () => {
    const box = session.sandbox;
    if (!box) { el.remove(); clearInterval(badgeTimer); badgeTimer = null; return; }
    el.textContent = `Custom dungeon, seed ${box.seed} (not saved)`;
  };
  badgeTimer = setInterval(tick, 400);
  tick();
}

export function showSeedEntry(back, seedText = '', depth = 2) {
  const KEY = 'display:inline-block;width:calc(25*var(--u));text-align:center;padding:0';
  const shown = seedText || '0';
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => `<button class="og-item seed-key" style="${KEY}" data-d="${d}">${d}</button>`).join('');
  renderPhone('Custom Dungeon', `
    <div class="og-title">Custom Dungeon</div>
    <div class="og-body og-list" tabindex="-1">
      <p class="og-prompt">Seed: <b>${escapeHtml(shown)}</b></p>
      <p class="og-prompt">${depth}. ${escapeHtml(levelName(depth))}</p>
      <p class="og-prompt">${isTouchUi() ? 'Tap digits; + and - set the depth.' : 'Type digits; +/- or Up/Down: depth.'} Not saved.</p>
      <div class="seed-keys" style="display:flex;flex-wrap:wrap;gap:2px">${keys}
        <button class="og-item" style="${KEY}" id="seed-del">Del</button>
        <button class="og-item" style="${KEY}" id="seed-up">+</button>
        <button class="og-item" style="${KEY}" id="seed-down">-</button>
      </div>
    </div>
    <div class="og-soft"><button id="og-back">Back</button><button id="og-ok">Enter</button></div>
  `);
  const again = (text, d = depth) => showSeedEntry(back, text, d);
  const type = (d) => { if (seedText.length < MAX_SEED_DIGITS) again(seedText + d); };
  const go = () => {
    const seed = parseSeed(seedText || '0');
    showPopup('Custom Dungeon',
      `Seed ${seed}, depth ${depth}. This is a copy of your character in a fresh game: nothing is saved.`,
      async () => { await enterCustomDungeon(depth, seed); showBadge(); });
  };
  const wrap = (d) => ((d - 2 + (LAST_LEVEL - 1)) % (LAST_LEVEL - 1)) + 2;
  document.querySelectorAll('.seed-key').forEach((b) => b.addEventListener('click', () => { sfx.click(); type(b.dataset.d); }));
  document.getElementById('seed-del').addEventListener('click', () => again(seedText.slice(0, -1)));
  document.getElementById('seed-up').addEventListener('click', () => again(seedText, wrap(depth + 1)));
  document.getElementById('seed-down').addEventListener('click', () => again(seedText, wrap(depth - 1)));
  document.getElementById('og-back').addEventListener('click', back);
  document.getElementById('og-ok').addEventListener('click', go);
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) type(e.key);
    else if (e.key === '+' || e.key === '=') again(seedText, wrap(depth + 1));
    else if (e.key === '-') again(seedText, wrap(depth - 1));
    else if (e.key === 'Backspace') again(seedText.slice(0, -1));
    else if (e.key === 'ArrowUp') again(seedText, wrap(depth + 1));
    else if (e.key === 'ArrowDown') again(seedText, wrap(depth - 1));
    else if (e.key === 'Enter') go();
    else if (e.key === 'Escape') back();
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);
  session.activeCleanup = () => window.removeEventListener('keydown', onKey);
}
