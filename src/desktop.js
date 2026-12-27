// What differs inside the Windows app (src-tauri/), and where Quit leads in the
// apps. Everything here does nothing in a browser.
const tauri = globalThis.window?.__TAURI__;

// Where the game's Quit leads: closes the app, or returns to the front page.
export function quitGame() {
  const android = globalThis.window?.OdsAndroid; // the Android app's bridge
  if (android?.quit) android.quit();
  else if (tauri) tauri.window.getCurrentWindow().close();
  else window.location.href = 'index.html';
}

// WebView shortcuts that would throw the player out of the game (reload, print)
// or open browser panels over it. Ctrl+R is close to R, the next-spell key.
export function isBrowserShortcut({ key, ctrlKey, metaKey }) {
  const name = key.toLowerCase();
  if (name === 'f3' || name === 'f5' || name === 'f7') return true;
  return (ctrlKey || metaKey) && ['r', 'p', 'f', 'g'].includes(name);
}

async function toggleFullscreen() {
  const view = tauri.window.getCurrentWindow();
  await view.setFullscreen(!(await view.isFullscreen()));
}

if (tauri) {
  // The front page is not part of the app.
  document.querySelector('.site-bar')?.remove();
  window.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('keydown', (event) => {
    if (isBrowserShortcut(event)) event.preventDefault();
    if (event.key !== 'F11') return;
    event.preventDefault();
    toggleFullscreen();
  }, true);
}
