import { migrateSaves } from './save.js';
import { loadCharData } from './data.js';
import { loadMutePref } from './audio.js';
import { showMainMenu } from './screens/menus.js';
import { showSplash } from './screens/splash.js';
import './features.js';
import './desktop.js';
import './fit.js';
import './platform.js';
import './haptics.js';
import './back.js';

async function boot() {
  const { classStats } = await loadCharData();
  // Damaged saves must never stop the game from starting.
  try {
    migrateSaves({ classStats });
  } catch (error) {
    console.warn('Could not upgrade the saved data:', error);
  }
  loadMutePref();
  await showSplash(showMainMenu);
}

boot();
