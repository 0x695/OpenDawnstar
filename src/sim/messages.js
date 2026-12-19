// Popup messages and their priorities (docs/spec/realtime.md, section 13).
// Pure. The original keeps a single slot, not a backlog: a message is either
// shown at once or dropped.
//
// popup = { lines, priority, ageMs }  // lines: [string, string] or null

export const POPUP_MS = 3000;
export const ALWAYS = -1;       // always accepted, then held at HELD
const HELD = 10;

const message = (first, second, priority) => ({ lines: [first, second], priority });

export const MESSAGES = {
  chestLocked: message('Chest', 'locked!', 4),
  notEnoughMagicka: message('Not enough', 'magicka!', 3),
  enemyArrived: message('Enemy', 'arrived!', 3),
  creatureAttacks: message('Creature', 'attacks!', 2),
  cannotCamp: message('Cannot', 'Camp!', 1),
  restDisturbed: message('Rest', 'disturbed!', 1),
  restComplete: message('Rest', 'complete!', 1),
  creatureDead: message('Creature', 'is dead!', 1),
  noMonster: message('No monster', 'here!', 1),
  chest: message('Chest', '', 1),
  severalItems: message('Several', 'items!', ALWAYS),
  inventoryFull: message('Inventory', 'full!', ALWAYS),
  noSpells: message('No spells!', '', ALWAYS),
};

// Names (monster, NPC, level: priority 1; found item, spell: ALWAYS). The
// renderer wraps `text` to two lines.
export const namedMessage = (text, priority = 1) => message(text, '', priority);

export const createPopup = () => ({ lines: null, priority: 0, ageMs: 0 });

export function showMessage(popup, { lines, priority }) {
  if (priority >= 0 && priority <= popup.priority) return false;
  popup.lines = lines;
  popup.priority = priority < 0 ? HELD : priority;
  popup.ageMs = 0;
  return true;
}

export function clearPopup(popup) {
  popup.lines = null;
  popup.priority = 0;
  popup.ageMs = 0;
}

export function tickPopup(popup, elapsedMs) {
  if (!popup.lines) return;
  popup.ageMs += elapsedMs;
  if (popup.ageMs > POPUP_MS) clearPopup(popup);
}
