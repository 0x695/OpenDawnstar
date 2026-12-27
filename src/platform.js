// Where the game runs: a touch device (css/touch.css applies under
// body.touch-ui) or the Android app (android/), which also marks its user agent.

export const ANDROID_UA = 'OpenDawnstarAndroid';

export function isAndroidApp(userAgent = globalThis.navigator?.userAgent) {
  return Boolean(userAgent?.includes(ANDROID_UA));
}

const matches = (query) => globalThis.window?.matchMedia?.(query)?.matches === true;

export function isTouchUi() {
  return isAndroidApp() || matches('(pointer: coarse)');
}

// A phone or tablet with no mouse or trackpad: nothing here can press keys.
export function isTouchOnly() {
  return isTouchUi() && !matches('(any-pointer: fine)');
}

function apply() {
  const body = globalThis.document?.body;
  if (!body?.classList) return;
  body.classList.toggle('touch-ui', isTouchUi());
  body.classList.toggle('android-app', isAndroidApp());
}

if (globalThis.window && globalThis.document) {
  apply();
  globalThis.window.matchMedia?.('(pointer: coarse)')?.addEventListener?.('change', apply);
  // The web page's top bar links to the front page, which the app does not have.
  if (isAndroidApp()) document.querySelector('.site-bar')?.remove();
  // A long press must not open the browser's menu over a held button.
  document.addEventListener('contextmenu', (event) => {
    if (isTouchUi() && event.target?.tagName !== 'INPUT') event.preventDefault();
  });
}
