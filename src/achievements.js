// Achievements runtime (Phase 2 extra): stores what is unlocked in the settings
// store, shows a toast and adds Settings > Achievements. Off while Original is
// on, and in a custom-seed dungeon. Rules are in sim/achievements.js.
import { getSetting, registerSettingsEntries, setSetting } from './settings.js';
import { isOriginal } from './save.js';
import { session } from './session.js';
import { ACHIEVEMENTS, createStats, evaluate, record } from './sim/achievements.js';
import { showMenu, showPopup } from './screens/ui.js';

const KEY = 'achievements';
const load = () => getSetting(KEY, { unlocked: {}, stats: createStats() });
const active = () => !isOriginal() && !session.sandbox;

function toast(achievement) {
  if (typeof document === 'undefined' || !document.body) return;
  if (!document.getElementById('ach-style')) {
    const style = document.createElement('style');
    style.id = 'ach-style';
    style.textContent = `.ach-toast{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;
      background:#111;color:#ffd23f;border:2px solid #ffd23f;padding:6px 12px;font:bold 14px sans-serif;
      border-radius:4px;box-shadow:0 2px 8px #000a;pointer-events:none;text-align:center}
      .ach-toast small{display:block;color:#ddd;font-weight:normal}`;
    document.head.appendChild(style);
  }
  const el = document.createElement('div');
  el.className = 'ach-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = '<span></span><small></small>';
  el.firstChild.textContent = `Achievement: ${achievement.name}`;
  el.lastChild.textContent = achievement.description;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function unlockNew(data) {
  const ids = evaluate({ stats: data.stats, player: session.player, quest: session.quest }, data.unlocked);
  if (!ids.length) return data;
  const unlocked = { ...data.unlocked };
  for (const id of ids) {
    unlocked[id] = Date.now();
    toast(ACHIEVEMENTS.find((a) => a.id === id));
  }
  return { ...data, unlocked };
}

// An event of sim/achievements.js. Does nothing while Original is on.
export function track(event) {
  if (!active()) return;
  const data = load();
  const next = unlockNew({ ...data, stats: record(data.stats, event) });
  setSetting(KEY, next);
}

// Re-checks what depends on state only (levels, accusation, ending). Called
// whenever progress is saved.
export function checkState() {
  if (!active()) return;
  const data = load();
  const next = unlockNew(data);
  if (next !== data) setSetting(KEY, next);
}

// Tick events from sim/step.js, plus where they happened.
export function trackSimEvents(events) {
  if (!active()) return;
  for (const event of events) {
    if (event.type === 'monsterDied') {
      const { level } = session.pos;
      const empty = session.world.level(level).monsters.every((m) => !m.alive);
      track({ type: 'monsterDied', cleared: level > 1 && empty ? level : null });
    } else if (event.type === 'death') {
      track({ type: 'death', siege: Boolean(session.quest?.ambush) && !session.quest.ended });
    }
  }
}

export function showAchievements(back, selected = 0) {
  const { unlocked } = load();
  const count = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
  showMenu({
    title: 'Achievements',
    prompt: `${count} of ${ACHIEVEMENTS.length} unlocked.`,
    selected,
    back,
    backLabel: 'Back',
    entries: ACHIEVEMENTS.map((a, i) => ({
      label: `${unlocked[a.id] ? '[x]' : '[ ]'} ${a.name}`,
      onSelect: () => showPopup(a.name, `${a.description}\n${unlocked[a.id] ? 'Unlocked.' : 'Locked.'}`,
        () => showAchievements(back, i)),
    })),
  });
}

registerSettingsEntries(({ refresh }) => [{
  id: 'achievements',
  label: 'Achievements',
  onSelect: () => showAchievements(() => refresh('achievements')),
}]);
