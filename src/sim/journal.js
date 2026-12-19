// The quest journal (a Phase 2 extra): a read-only summary of sim/quest.js state.
// Never reveals the traitor before the accusation. Pure.
// journal(quest, player, strings, { level }) -> { sections: [{ title, lines }] }

import { levelName } from './world.js';
import { CHAMPION_NAMES, CLUE_LOG_ENTRIES, clueLog, advancement } from './quest.js';

const CHAMPION_LEVELS = [3, 12, 21, 30];

export function journal(quest, player, strings, { levelNames = CHAMPION_LEVELS.map(levelName) } = {}) {
  const sections = [];

  // Traitor
  const traitor = [];
  if (quest.accused === null) {
    traitor.push('One of the four champions is a traitor. You may accuse one of them, once, in Options.');
  } else {
    const right = quest.accused === quest.traitor;
    traitor.push(`You accused ${CHAMPION_NAMES[quest.accused]}.`);
    traitor.push(right
      ? 'You were right. The traitor is exposed.'
      : `You were wrong. The traitor was ${CHAMPION_NAMES[quest.traitor]}.`);
  }
  sections.push({ title: 'The Traitor', lines: traitor });

  // Champions
  const champs = CHAMPION_NAMES.map((name, c) => {
    const s = quest.champions[c];
    const asked = quest.flags.slice(18 * c, 18 * c + 18).filter(Boolean).length;
    const where = s.firstVisit ? `not met (${levelNames[c]}, level ${CHAMPION_LEVELS[c]})` : 'met';
    return `${name}: ${where}. Aid ${s.aid}. Questions asked ${asked}.`;
  });
  sections.push({ title: 'Champions', lines: champs });

  // Clues
  const clueCounts = CLUE_LOG_ENTRIES.map((label, i) => `${label}: ${clueLog(quest, i, strings).lines.length}`);
  const rumors = quest.flags.slice(90, 96).filter(Boolean).length;
  sections.push({
    title: 'Clues gathered',
    lines: [clueCounts.join(', '), `Rumors heard ${rumors} of 6. See the Clue Log for the words.`],
  });

  // Siege
  const siege = [];
  if (quest.ended === 'victory') siege.push('The siege is broken. Dawnstar is saved.');
  else if (quest.ended === 'overrun') siege.push('Dawnstar was overrun.');
  else if (quest.ambush) {
    siege.push(`The siege is under way (${quest.ambush.seconds} seconds). Hold out and slay the leader.`);
  } else siege.push('The siege has not begun. It starts when you accuse a champion.');
  sections.push({ title: 'The Siege', lines: siege });

  // Goal
  sections.push({ title: 'Goal', lines: goals(quest, player) });
  return { sections };
}

export function goals(quest, player) {
  if (quest.ended) return ['The story is over.'];
  if (quest.ambush) return ['Defeat the attackers. The final boss comes late in the siege.'];
  const goals = [];
  const unmet = CHAMPION_NAMES.filter((_, c) => quest.champions[c].firstVisit);
  if (quest.eustaciaFirstVisit && quest.rumorStep === 0) goals.push('Speak to Eustacia in the camp.');
  if (unmet.length) goals.push(`Find the champions: ${unmet.join(', ')}.`);
  if (quest.champions.some((s) => s.aid === 0 && !s.firstVisit)) {
    goals.push('Befriend, threaten or give gifts to champions to earn aid, then ask about the others.');
  }
  const adv = advancement(player?.giftPoints || 0);
  if (adv > quest.rumorStep) goals.push('Eustacia has more rumors for you.');
  const rumors = quest.flags.slice(90, 96).filter(Boolean).length;
  const asked = quest.flags.slice(0, 72).filter(Boolean).length;
  if (!unmet.length && (rumors > 0 || asked > 0)) goals.push('Compare the clues and decide who the traitor is.');
  if (!goals.length) goals.push('Explore the dungeons and gather clues.');
  return goals;
}
