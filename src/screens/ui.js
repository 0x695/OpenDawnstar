// The list-and-popup screen the in-game menus are built from, in the style of
// the original's: tap or click an entry, or use the arrows with Enter, and
// Escape to go back.
import { sfx } from '../audio.js';
import { render, session } from '../session.js';

export const escapeHtml = (text) => String(text ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const MOVES = { arrowup: -1, w: -1, 2: -1, arrowdown: 1, s: 1, 8: 1 };

// prompt: plain text. html: markup shown above the entries (escape anything
// that is not ours). entries: [{ label, onSelect, disabled }]. back: where the
// Back button and Escape lead; without it the screen can only be answered.
export function showMenu({
  title, prompt = '', html = '', entries = [], selected = 0, back = null, backLabel = 'Back',
}) {
  render(`
    <div class="og-menu" role="dialog" aria-label="${escapeHtml(title)}">
      <div class="og-menu-header">${escapeHtml(title)}</div>
      <div class="og-menu-body">
        ${prompt || html ? `<div class="og-content">${prompt ? `<p class="og-prompt">${escapeHtml(prompt)}</p>` : ''}${html}</div>` : ''}
        <div id="og-entries"></div>
      </div>
      <div class="og-menu-footer">
        ${back ? `<button id="og-back">${escapeHtml(backLabel)}</button>` : '<span></span>'}
        <span></span>
      </div>
    </div>
  `);
  const list = document.getElementById('og-entries');
  const buttons = entries.map(({ label, onSelect, disabled }) => {
    const button = document.createElement('button');
    button.className = 'og-menu-item';
    button.textContent = label;
    button.disabled = Boolean(disabled);
    button.addEventListener('click', () => { sfx.click(); onSelect(); });
    button.addEventListener('focus', () => {
      buttons.forEach((other) => other.classList.toggle('selected', other === button));
    });
    list.appendChild(button);
    return button;
  });
  const goBack = back && (() => { sfx.click(); back(); });
  const backButton = document.getElementById('og-back');
  if (goBack) backButton.addEventListener('click', goBack);

  const enabled = buttons.filter((button) => !button.disabled);
  const first = buttons[Math.min(selected, buttons.length - 1)];
  (first && !first.disabled ? first : enabled[0] ?? backButton)?.focus();

  const onKey = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = String(event.key).toLowerCase();
    if ((key === 'escape' || key === 'backspace') && goBack) {
      event.preventDefault();
      if (!event.repeat) goBack();
    } else if (MOVES[key] && enabled.length) {
      event.preventDefault();
      const at = enabled.indexOf(document.activeElement);
      const next = at < 0 ? 0 : (at + MOVES[key] + enabled.length) % enabled.length;
      enabled[next].focus();
    }
  };
  window.addEventListener('keydown', onKey);
  session.activeCleanup = () => window.removeEventListener('keydown', onKey);
}

// A message with an OK button.
export function showPopup(title, text, next) {
  showMenu({ title, prompt: text, entries: [{ label: 'OK', onSelect: next }] });
}

export function statRows(rows) {
  return rows.map(([label, value]) => (
    `<div class="og-stat-row"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`
  )).join('');
}
