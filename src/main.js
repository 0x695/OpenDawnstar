import { getFlag, migrateSaves } from './save.js';
import { loadCharData } from './data.js';
import { loadMutePref } from './audio.js';
import { showWelcome, showMainMenu } from './screens/menus.js';

async function boot() {
  const { classStats } = await loadCharData();
  migrateSaves({ classStats });
  loadMutePref();
  if (!getFlag('welcomed')) {
    showWelcome();
  } else {
    showMainMenu();
  }
}

boot();
