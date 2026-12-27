// The in-game screen should not need scrolling: scrolling is awkward when a
// swipe on the view moves the player. Where the view and its buttons are too
// tall, the view shrinks and the buttons keep their size. Landscape windows are
// laid out side by side in css/fit.css instead.
const SIDE_BY_SIDE = '(orientation:landscape) and (max-height:800px)';
const MIN_WIDTH = 220;

export function fitView() {
  const screen = document.querySelector('#app .screen:has(.touch-pad)');
  const view = screen?.querySelector('.fp-screen, #dg-canvas');
  if (!view) return;
  // On touch devices css/touch.css sizes the view.
  if (document.body.classList.contains('touch-ui')) { view.style.maxWidth = ''; return; }
  // The map canvas has a cap of its own (dungeonView.js): its drawn size.
  view.style.maxWidth = view.id === 'dg-canvas' ? `${view.width}px` : '';
  if (window.matchMedia(SIDE_BY_SIDE).matches) return;
  const need = screen.getBoundingClientRect().bottom + window.scrollY + 8 - window.innerHeight;
  if (need <= 0) return;
  const { width, height } = view.getBoundingClientRect();
  view.style.maxWidth = `${Math.max(MIN_WIDTH, ((height - need) * width) / height)}px`;
}

if (globalThis.window?.MutationObserver) {
  const app = document.getElementById('app');
  new window.MutationObserver(fitView).observe(app, { childList: true, subtree: true });
  // After display.js has resized for the new window.
  window.addEventListener('resize', () => window.requestAnimationFrame(fitView));
}
