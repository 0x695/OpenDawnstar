import { migrateSaves } from './save.js';
import { loadCharData } from './data.js';
import { loadMutePref } from './audio.js';
import { showMainMenu } from './screens/menus.js';
import { showSplash } from './screens/splash.js';
import './features.js';

async function boot() {
  const { classStats } = await loadCharData();
  migrateSaves({ classStats });
  loadMutePref();
  await showSplash(showMainMenu);
}

boot();
