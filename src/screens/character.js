// The character's screens: status, skills, spells and the level-up choice.
import { loadCharData, loadSpellData } from '../data.js';
import { session } from '../session.js';
import { ensurePlayer, ensureQuest, persistProgress } from '../play.js';
import { onLevelUp } from '../sim/quest.js';
import { sfx } from '../audio.js';
import { isOriginal } from '../save.js';
import {
  LEVEL_UP_POINTS, SKILL_XP_PER_RANK, LEVEL_XP_PER_LEVEL, applyLevelUp, levelUpChoices,
} from '../sim/advance.js';
import { AILMENT_NAMES, activeAilments, effectiveFatigue, effectiveHp, effectiveMagicka } from '../sim/effects.js';
import { readySpell } from '../sim/magic.js';
import { readiedSpell } from '../sim/step.js';
import { showMenu, showPopup } from './ui.js';

// charin.json lists each attribute as a name followed by its "increases" line.
const attributeNames = (data) => data.descA.filter((_, i) => i % 2 === 0);

export async function showStats(backTo) {
  const data = await loadCharData();
  const player = ensurePlayer();
  const ailments = activeAilments(player).map((id) => AILMENT_NAMES[id - 1]);
  const names = attributeNames(data);
  showPopup('Stats', [
    player.name,
    data.classNames[player.classIndex],
    `Level ${player.level} (${player.levelXp}/${LEVEL_XP_PER_LEVEL})`,
    `Health: ${effectiveHp(player)}/${player.maxHp}`,
    `Magicka: ${effectiveMagicka(player)}/${player.maxMagicka}`,
    `Fatigue: ${effectiveFatigue(player)}/${player.maxFatigue}`,
    '',
    'Status ailments:',
    ...(ailments.length ? ailments : ['None']),
    '',
    `Gift points found: ${player.giftPoints}`,
    '',
    'Attributes:',
    ...names.map((name, i) => `${name}: ${player.attrs[i]}`),
  ].join('\n'), backTo);
}

export async function showSkills(backTo, selected = 0) {
  const data = await loadCharData();
  const player = ensurePlayer();
  const known = player.skillPairs
    .map(([rank, , xp = 0], index) => ({ rank, xp, name: data.skillNames[index] }))
    .filter((skill) => skill.rank > 0);
  showMenu({
    title: 'Skills',
    prompt: 'Your Skills:',
    back: backTo,
    selected,
    entries: known.map((skill, i) => ({
      label: `${skill.name}: ${skill.rank}`,
      onSelect: () => showPopup(
        'Skill Info',
        `${skill.name}\nRank: ${skill.rank}\nExp: ${skill.xp}/${SKILL_XP_PER_RANK}`,
        () => showSkills(backTo, i),
      ),
    })),
  });
}

export async function showSpellsList(backTo, selected = 0) {
  const [data, spells] = await Promise.all([loadCharData(), loadSpellData()]);
  const player = ensurePlayer();
  const ready = readiedSpell(player);
  const known = player.knownSpellIds;
  showMenu({
    title: 'Spells',
    prompt: known.length ? 'Your Spells:' : 'No spells known.',
    back: backTo,
    selected,
    entries: known.map((id, i) => {
      const spell = spells[id - 1];
      const back = () => showSpellsList(backTo, i);
      return {
        label: `${id === ready ? 'R: ' : ''}${spell.name}`,
        onSelect: () => showMenu({
          title: 'Spell Info',
          prompt: `${spell.name}\n${data.skillNames[spell.h]}\nCost: ${spell.e}\n${spell.description}`,
          back,
          entries: [{
            label: 'Ready Spell',
            onSelect: () => {
              readySpell(player, id);
              persistProgress();
              back();
            },
          }],
        }),
      };
    }),
  });
}

// Three attribute choices, +3, +2 and +1, with no way to back out. done() runs
// after the third.
export async function showLevelUp(done, picks = []) {
  const data = await loadCharData();
  const { player } = session;
  const names = attributeNames(data);
  const gain = (attr) => picks.reduce((sum, pick, i) => (pick === attr ? sum + LEVEL_UP_POINTS[i] : sum), 0);
  showMenu({
    title: 'Level Up',
    prompt: `Select an attribute to increase ${LEVEL_UP_POINTS[picks.length]} ${
      LEVEL_UP_POINTS[picks.length] === 1 ? 'point' : 'points'}:`,
    entries: levelUpChoices(player).map((attr) => ({
      label: isOriginal() ? names[attr] : `${names[attr]} ${player.attrs[attr] + gain(attr)}`,
      onSelect: () => {
        const next = [...picks, attr];
        if (next.length < LEVEL_UP_POINTS.length) {
          showLevelUp(done, next);
          return;
        }
        if (applyLevelUp(player, next)?.championReset) onLevelUp(ensureQuest());
        sfx.levelUp();
        persistProgress();
        done();
      },
    })),
  });
}
