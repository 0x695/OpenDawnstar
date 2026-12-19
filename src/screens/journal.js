// The quest journal: a read-only summary of the quest (traitor, champions,
// clues, siege, goal). A Phase 2 extra, off while Original is on. The words of
// the clues themselves stay in the Clue Log.
import { isOriginal } from '../save.js';
import { loadNpcStrings } from '../data.js';
import { ensureQuest, mountDungeon } from '../play.js';
import { session } from '../session.js';
import { journal } from '../sim/journal.js';
import { showMenu } from './ui.js';

export async function showJournal(backTo = () => mountDungeon()) {
  if (isOriginal()) return;
  const strings = await loadNpcStrings();
  const { sections } = journal(ensureQuest(), session.player, strings);
  showMenu({
    title: 'Journal',
    kind: 'message',
    back: backTo,
    backLabel: 'Back',
    prompt: sections.map(({ title, lines }) => `${title}\n${lines.join('\n')}`).join('\n \n'),
  });
}
