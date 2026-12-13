// The character's screens: status, skills, spells and the level-up choice.
import { loadCharData, loadSpellData } from '../data.js';
import { session, ensureQuestState, persistQuestState } from '../session.js';
import { ensurePlayer, persistProgress } from '../play.js';
import { resetChampions } from '../quest.js';
import { sfx } from '../audio.js';
import {
  LEVEL_UP_POINTS, SKILL_XP_PER_RANK, LEVEL_XP_PER_LEVEL, applyLevelUp, levelUpChoices,
} from '../sim/advance.js';
import { AILMENT_NAMES, activeAilments, effectiveFatigue, effectiveHp, effectiveMagicka } from '../sim/effects.js';
import { readySpell } from '../sim/magic.js';
import { readiedSpell } from '../sim/step.js';
import { showMenu, statRows } from './ui.js';

// charin.json lists each attribute as a name followed by its "increases" line.
const attributeNames = (data) => data.descA.filter((_, i) => i % 2 === 0);

export async function showStats(backTo) {
  const data = await loadCharData();
  const player = ensurePlayer();
  const ailments = activeAilments(player).map((id) => AILMENT_NAMES[id - 1]);
  showMenu({
    title: 'Stats',
    back: backTo,
    html: `
      <h2>${data.classNames[player.classIndex]}</h2>
      ${statRows([
        ['Name', player.name],
        ['Level', `${player.level} (${player.levelXp}/${LEVEL_XP_PER_LEVEL})`],
        ['Health', `${effectiveHp(player)} / ${player.maxHp}`],
        ['Magicka', `${effectiveMagicka(player)} / ${player.maxMagicka}`],
        ['Fatigue', `${effectiveFatigue(player)} / ${player.maxFatigue}`],
        ['Status ailments', ailments.join(', ') || 'None'],
        ['Gift points found', player.giftPoints],
      ])}
      <h2>Attributes</h2>
      ${statRows(attributeNames(data).map((name, i) => [name, player.attrs[i]]))}
    `,
  });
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
      onSelect: () => showMenu({
        title: 'Skill Info',
        html: statRows([
          ['Skill', skill.name], ['Rank', skill.rank], ['Experience', `${skill.xp}/${SKILL_XP_PER_RANK}`],
        ]),
        back: () => showSkills(backTo, i),
      }),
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
          html: `${statRows([
            ['Spell', spell.name], ['Skill', data.skillNames[spell.h]], ['Cost', `${spell.e} magicka`],
          ])}<p>${spell.description}</p>`,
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
    prompt: `Level ${player.level}! Choose an attribute to raise by ${LEVEL_UP_POINTS[picks.length]}.`,
    entries: levelUpChoices(player).map((attr) => ({
      label: `${names[attr]} ${player.attrs[attr] + gain(attr)}`,
      onSelect: () => {
        const next = [...picks, attr];
        if (next.length < LEVEL_UP_POINTS.length) {
          showLevelUp(done, next);
          return;
        }
        if (applyLevelUp(player, next)?.championReset) {
          resetChampions(ensureQuestState());
          persistQuestState();
        }
        sfx.levelUp();
        persistProgress();
        done();
      },
    })),
  });
}
