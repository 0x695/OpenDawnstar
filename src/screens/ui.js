// The original's screens (menus, message popups, "Please Wait"), drawn as HTML
// on a 176x208 "phone screen": black title bar, blue body, yellow entries and a
// white soft-key bar. Tap or click an entry, or use the arrows with Enter, and
// Escape for the left soft key.
import { sfx } from '../audio.js';
import { render, session } from '../session.js';

export const escapeHtml = (text) => String(text ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The help texts were assembled from pieces with nothing between them, so
// sentences run together ("combat.You can"). The data stays as it is.
export const spaceSentences = (text) => text.replace(/([.!?)])(?=[A-Z])/g, '$1 ');

const MOVES = { arrowup: -1, w: -1, 2: -1, arrowdown: 1, s: 1, 8: 1 };

// Draws an empty phone screen. variant: extra class for the screen.
export function renderPhone(label, html, variant = '') {
  render(`
    <div class="og-screen" role="dialog" aria-label="${escapeHtml(label)}">
      <div class="og-phone ${variant}">${html}</div>
    </div>
  `);
}

// prompt: plain text. html: markup shown below it (escape anything that is not
// ours). entries: [{ label, onSelect, disabled }]. back: where the left soft key
// and Escape lead. ok: what the right soft key does on a screen without entries;
// with entries it selects the highlighted one. kind: 'menu' (a plain list such
// as the Main Menu), 'list' (prompt and list) or 'message' (a popup).
export function showMenu({
  title, prompt = '', html = '', entries = [], selected = 0,
  back = null, backLabel = 'Cancel', ok = null, okLabel = 'Ok', kind = 'list',
}) {
  renderPhone(title, `
    <div class="og-title">${escapeHtml(title)}</div>
    <div class="og-body og-${kind}" tabindex="-1">
      ${prompt ? `<p class="og-prompt">${escapeHtml(prompt)}</p>` : ''}${html}
      <div class="og-entries"></div>
    </div>
    <div class="og-more" aria-hidden="true"><i class="og-up"></i><i class="og-down"></i></div>
    <div class="og-soft">
      ${back ? `<button id="og-back">${escapeHtml(backLabel)}</button>` : ''}
      ${entries.length || ok ? `<button id="og-ok">${entries.length ? 'Select' : escapeHtml(okLabel)}</button>` : ''}
    </div>
  `);
  const body = document.querySelector('.og-body');
  const list = document.querySelector('.og-entries');
  let current = null;
  const buttons = entries.map(({ label, onSelect, disabled }) => {
    const button = document.createElement('button');
    button.className = 'og-item';
    button.textContent = label;
    button.disabled = Boolean(disabled);
    button.addEventListener('click', () => { sfx.click(); onSelect(); });
    button.addEventListener('focus', () => highlight(button));
    list.appendChild(button);
    return button;
  });
  function highlight(button) {
    current = button;
    buttons.forEach((other) => other.classList.toggle('selected', other === button));
  }

  const goBack = back && (() => { sfx.click(); back(); });
  const backButton = document.getElementById('og-back');
  if (goBack) backButton.addEventListener('click', goBack);
  const okButton = document.getElementById('og-ok');
  okButton?.addEventListener('click', () => {
    if (entries.length) current?.click();
    else {
      sfx.click();
      ok();
    }
  });

  const enabled = buttons.filter((button) => !button.disabled);
  const wanted = buttons[Math.min(selected, buttons.length - 1)];
  const first = wanted && !wanted.disabled ? wanted : enabled[0];
  if (first) {
    highlight(first);
    first.focus();
  } else (okButton ?? backButton)?.focus();

  // The little triangles that say there is more above or below.
  const arrows = () => {
    document.querySelector('.og-up')?.classList.toggle('on', body.scrollTop > 2);
    document.querySelector('.og-down')?.classList.toggle(
      'on', body.scrollTop + body.clientHeight < body.scrollHeight - 2,
    );
  };
  body.addEventListener('scroll', arrows);
  window.addEventListener('resize', arrows);
  arrows();

  const onKey = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = String(event.key).toLowerCase();
    // A held key answers one screen, not the ones that follow.
    if (event.repeat && (key === 'enter' || key === ' ')) {
      event.preventDefault();
    } else if ((key === 'escape' || key === 'backspace') && goBack) {
      event.preventDefault();
      if (!event.repeat) goBack();
    } else if (MOVES[key]) {
      event.preventDefault();
      if (enabled.length) {
        const at = enabled.indexOf(current);
        enabled[(at + MOVES[key] + enabled.length) % enabled.length].focus();
      } else body.scrollTop += MOVES[key] * 32;
    } else if (key === 'enter' && document.activeElement === document.body) {
      event.preventDefault();
      okButton?.click();
    }
  };
  window.addEventListener('keydown', onKey);
  session.activeCleanup = () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', arrows);
  };
}

// A message with an Ok button.
export function showPopup(title, text, next, okLabel = 'Ok') {
  showMenu({ title, prompt: text, ok: next, okLabel, kind: 'message' });
}

// "Saving Game, Please Wait" with its bar. Nothing here takes long, so the bar
// only runs for a moment. Resolves to false if another screen took over.
export function showProgress(title, ms = 600) {
  renderPhone(title, `
    <div class="og-wait" role="status">
      <p>${escapeHtml(title)}</p>
      <p>Please Wait</p>
      <div class="og-bar"><i style="animation-duration:${ms}ms"></i></div>
    </div>
  `);
  const serial = session.screenSerial;
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(serial === session.screenSerial), ms);
  });
}
