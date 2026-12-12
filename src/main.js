import { getFlag, migrateSaves } from './save.js';
import { loadMutePref } from './audio.js';
import { showWelcome, showMainMenu } from './screens/menus.js';

function boot() {
  migrateSaves();
  loadMutePref();
  if (!getFlag('welcomed')) {
    showWelcome();
  } else {
    showMainMenu();
  }
}

boot();
