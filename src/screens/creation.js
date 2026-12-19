// A new game: class, class info, name, welcome and the two introduction pages.
import { saveCharacter, clearProgress, saveQuestState, isOriginal } from '../save.js';
import { CLASS_STATS } from '../wikiData.js';
import { createQuest } from '../sim/quest.js';
import { loadCharData, loadItemData, loadNpcStrings } from '../data.js';
import { session } from '../session.js';
import { enterCamp, resetRun, rollDie } from '../play.js';
import { grantStartingItems } from '../sim/inventory.js';
import { createPlayer, STARTING_GOLD, EXTRA_STARTING_GOLD } from '../sim/player.js';
import { NEW_GAME_START } from '../sim/world.js';
import { showMainMenu } from './menus.js';
import { escapeHtml, renderPhone, showMenu, showPopup, showProgress } from './ui.js';
import { offerTutorial } from './tutorial.js';

const NAME_MIN = 3;

export async function showClassSelect() {
  const data = await loadCharData();
  showMenu({
    title: 'New Game',
    prompt: 'Select a Class:',
    selected: session.selectedClassIndex,
    back: () => showMainMenu(0),
    entries: data.classNames.map((label, i) => ({
      label,
      onSelect: () => {
        session.selectedClassIndex = i;
        showCharacterMain();
      },
    })),
  });
}

export async function showCharacterMain(selected = 0) {
  const data = await loadCharData();
  const name = data.classNames[session.selectedClassIndex];
  showMenu({
    title: 'Character',
    prompt: 'You selected:',
    html: `<p class="og-footer">${escapeHtml(name)}</p>`,
    selected,
    back: showClassSelect,
    entries: [
      { label: 'See Class Info', onSelect: showClassInfo },
      {
        label: 'Create Character',
        onSelect: () => showPopup(
          'New Character', "Character Created!\n \nPress 'Ok' to enter a name", () => showNameEntry(),
        ),
      },
    ],
  });
}

export async function showClassInfo() {
  const data = await loadCharData();
  const idx = session.selectedClassIndex;
  const name = data.classNames[idx];
  const player = createPlayer('', data.classStats[idx]);
  // charin.json lists each attribute as a name followed by its "increases" line.
  const attributes = data.descA.filter((_, i) => i % 2 === 0);
  const text = [
    `${CLASS_STATS[name].race} ${name}`,
    `Level: ${player.level}`,
    `Health: ${player.maxHp}`,
    `Magicka: ${player.maxMagicka}`,
    `Fatigue: ${player.maxFatigue}`,
    ...attributes.map((label, i) => `${label}: ${player.attrs[i]}`),
    ...player.skillPairs
      .map(([rank], i) => (rank > 0 ? `${data.skillNames[i]}: ${rank}` : null))
      .filter(Boolean),
  ].join('\n');
  showPopup('Info', text, () => showCharacterMain(0));
}

export function showNameEntry(typed = '') {
  renderPhone('Enter name', `
    <div class="og-title">Enter name</div>
    <form class="og-body og-message" novalidate>
      <label class="og-prompt" for="name">Enter a name for your character</label>
      <input type="text" id="name" maxlength="10" autocomplete="off" value="${escapeHtml(typed)}">
    </form>
    <div class="og-soft">
      <button type="button" id="og-back">Cancel</button>
      <button type="button" id="og-ok">Ok</button>
    </div>
  `);
  const input = document.getElementById('name');
  input.focus();
  let submitted = false;
  const confirm = () => {
    const name = input.value.trim();
    if (name.length < NAME_MIN) {
      showPopup(
        'Error', `Your character name must be at least ${NAME_MIN} letters`,
        () => showNameEntry(name),
      );
    } else if (!submitted) {
      submitted = true;
      createCharacter(name);
    }
  };
  document.querySelector('.og-body').addEventListener('submit', (event) => {
    event.preventDefault();
    confirm();
  });
  document.getElementById('og-ok').addEventListener('click', confirm);
  document.getElementById('og-back').addEventListener('click', () => showCharacterMain(1));
}

async function createCharacter(name) {
  const [data, items] = await Promise.all([loadCharData(), loadItemData()]);
  const gold = isOriginal() ? STARTING_GOLD : EXTRA_STARTING_GOLD;
  const player = createPlayer(name, data.classStats[session.selectedClassIndex], gold);
  grantStartingItems(player, items);
  saveCharacter(player);
  clearProgress(); // fresh character shouldn't inherit a previous one's in-dungeon state
  resetRun(); // nor a previous one's world
  session.quest = createQuest(rollDie); // a new traitor for every playthrough
  saveQuestState(session.quest);
  if (await showProgress('Creating New Game')) showIntroduction();
}

async function showIntroduction() {
  const strings = await loadNpcStrings();
  const enter = () => offerTutorial(() => enterCamp(NEW_GAME_START));
  const second = () => showPopup('Introduction', `${strings[9][4]}\n${strings[9][5]}`, enter);
  const first = () => showPopup('Introduction', strings[9][3], second);
  showPopup('Welcome', 'Welcome to The Elder Scrolls Travels!', first);
}
