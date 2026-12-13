// The screens that end something: death, and how the final waves end. Fighting
// and chests happen in the dungeon view itself (sim/step.js).
import { render } from '../session.js';
import { enterCamp } from '../play.js';
import { showMainMenu } from './menus.js';

// lost: how many unworn items the death cost.
export function showGameOver(lost) {
  // Real mechanic, confirmed on https://en.uesp.net/wiki/Dawnstar:Getting_Started:
  // "monsters and thieves have looted your dead body for every unequipped
  // item in your inventory, Gift Items excluded... unless they were
  // equipped when you died."
  render(`
    <h1>You have fallen</h1>
    <p class="sub">A scout found you, but not before someone picked over your corpse. At least you are healthy now.</p>
    ${lost > 0 ? `<p class="sub" style="opacity:.75">You lost ${lost} unequipped item${lost === 1 ? '' : 's'} to looters. Equipped gear and Gift Items were safe.</p>` : ''}
    <div class="btn-row"><button class="btn" id="menu">Continue</button></div>
  `);
  // You wake up in front of Eustacia in Dawnstar, not the main menu.
  document.getElementById('menu').addEventListener('click', () => enterCamp());
}

export function showVictory() {
  render(`
    <h1>Victory</h1>
    <p class="sub">The last of the attackers has fallen. Dawnstar is saved.</p>
    <div class="btn-row"><button class="btn" id="continue">Continue</button></div>
  `);
  document.getElementById('continue').addEventListener('click', () => enterCamp());
}

export function showOverrun() {
  render(`
    <h1>Dawnstar is overrun</h1>
    <p class="sub">Too many attackers got into the town. The survivors drive them off, and Eustacia waits to hear your accusation again.</p>
    <div class="btn-row"><button class="btn" id="menu">Continue</button></div>
  `);
  document.getElementById('menu').addEventListener('click', () => showMainMenu());
}
