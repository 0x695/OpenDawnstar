// The Android back button. The app calls window.odsBack(): true when the game
// used it, false at the main menu (or before the game is up), so the app goes
// to the background.

const SPLASH = 'The Elder Scrolls Travels: Dawnstar';

// What back does, given what is on screen: 'resume', 'back', 'no', 'ok',
// 'skip', 'options', 'swallow' (a choice that cannot be backed out of, or a
// wait) or 'leave'.
export function backAction({
  paused = false, screen = null, hasBack = false, hasNo = false, hasOk = false,
  entries = 0, skippable = false, dungeon = false, loading = false,
}) {
  if (paused) return 'resume';
  if (screen === null) return dungeon ? 'options' : loading ? 'swallow' : 'leave';
  if (screen === SPLASH) return skippable ? 'skip' : 'leave';
  if (hasBack) return 'back';
  if (screen === 'Main Menu') return 'leave';
  if (hasNo) return 'no';
  if (hasOk && !entries) return 'ok';
  return 'swallow';
}

function handleBack() {
  const find = (selector) => document.querySelector(selector);
  const screen = find('.og-screen');
  const entries = [...document.querySelectorAll('.og-screen .og-item')];
  const no = entries.find((button) => /^No\b/.test(button.textContent));
  const options = find('#fp-options') ?? find('#dg-options');
  const targets = {
    resume: find('#pause-overlay'),
    back: find('#og-back'),
    no,
    ok: find('#og-ok'),
    skip: find('.og-phone'),
    options,
  };
  const action = backAction({
    paused: Boolean(targets.resume),
    screen: screen ? screen.getAttribute('aria-label') : null,
    hasBack: Boolean(targets.back),
    hasNo: Boolean(no),
    hasOk: Boolean(targets.ok),
    entries: entries.length,
    skippable: Boolean(find('.og-skip')),
    dungeon: Boolean(options),
    loading: Boolean(find('#app')?.firstElementChild),
  });
  if (action === 'leave') return false;
  targets[action]?.click();
  return true;
}

if (globalThis.window) window.odsBack = handleBack;
