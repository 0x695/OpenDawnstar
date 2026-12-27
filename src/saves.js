// Save slots and save files, added by this port (Phase 2). With Original on
// there is only the original's one save and none of this shows.
//  - pickSlot(): the slot list used by Save Game, Load Game and Continue.
//  - Settings > Export Saves / Import Saves (see saveTransfer.js).
import { SAVE_SLOTS, loadSaveSlot } from './save.js';
import { registerSettingsEntries } from './settings.js';
import { levelName } from './sim/world.js';
import { loadCharData } from './data.js';
import { showMenu, showPopup } from './screens/ui.js';
import { isAndroidApp } from './platform.js';
import {
  applyImport, buildExport, describeImport, exportFileName, parseImport,
} from './saveTransfer.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

export function formatDate(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// One line about a stored slot: name, class, level, place, date.
export function describeSlot(slot, classNames = []) {
  if (!slot?.character) return null;
  const { name, classIndex, level } = slot.character;
  const parts = [`${name}, ${classNames[classIndex] ?? 'Adventurer'} ${level ?? 1}`];
  if (slot.progress?.level) parts.push(levelName(slot.progress.level));
  const date = formatDate(slot.savedAt);
  if (date) parts.push(date);
  return parts.join(' - ');
}

// Lists the slots. mode 'save' offers all of them (a full one is replaced after
// a Yes/No); 'load' and 'continue' offer the filled ones. onPick(n). For
// 'continue', onAuto continues from the autosave, as Continue Game always did.
export async function pickSlot({ mode, back, onPick, onAuto = null }) {
  const classNames = (await loadCharData()).classNames;
  const entries = [];
  if (mode === 'continue' && onAuto) entries.push({ label: 'Latest progress', onSelect: onAuto });
  for (let n = 1; n <= SAVE_SLOTS; n++) {
    const text = describeSlot(loadSaveSlot(n), classNames);
    if (!text && mode !== 'save') continue;
    entries.push({
      label: `${n}. ${text ?? 'Empty'}`,
      onSelect: () => (mode === 'save' && text ? confirmOverwrite(n, text, back, onPick) : onPick(n)),
    });
  }
  const title = mode === 'save' ? 'Save Game' : mode === 'load' ? 'Load Game' : 'Continue Game';
  showMenu({
    title,
    prompt: mode === 'save' ? 'Choose a slot.' : 'Choose a save.',
    entries,
    back,
  });
}

function confirmOverwrite(n, text, back, onPick) {
  showMenu({
    title: 'Overwrite?',
    prompt: `Replace slot ${n} (${text})?`,
    entries: [
      { label: 'Yes', onSelect: () => onPick(n) },
      { label: 'No', onSelect: back },
    ],
  });
}

export const hasManualSave = () => {
  for (let n = 1; n <= SAVE_SLOTS; n++) if (loadSaveSlot(n)) return true;
  return false;
};

// ---- Export and import ----

function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportSaves(back) {
  const bundle = buildExport();
  if (!Object.keys(bundle.data).length) {
    showPopup('Export Saves', 'There is nothing to export yet.', back);
    return;
  }
  const text = JSON.stringify(bundle, null, 1);
  // A WebView drops blob downloads; the Android app writes the file itself.
  if (window.OdsAndroid?.saveFile) {
    window.OdsAndroid.saveFile(exportFileName(), text);
    showPopup('Export Saves', 'Choose where to keep the save file.', back);
    return;
  }
  if (isAndroidApp()) {
    showPopup('Export Saves', 'This app cannot write the file.', back);
    return;
  }
  download(text, exportFileName());
  showPopup('Export Saves', 'The saves were written to a file in your downloads.', back);
}

function importSaves(back) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.style.display = 'none';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    let text = '';
    try { text = await file.text(); } catch { /* reported as not a save file */ }
    const result = parseImport(text);
    if (!result.ok) {
      showPopup('Import Saves', result.error, back);
      return;
    }
    const lines = describeImport(result.bundle);
    showMenu({
      title: 'Import Saves',
      prompt: `${lines.join('\n') || 'Settings only.'}\n\nThis replaces all your saves and settings. Continue?`,
      entries: [{
        label: 'Yes',
        onSelect: async () => {
          const applied = applyImport(result.bundle, await loadCharData());
          showPopup('Import Saves', applied.ok ? 'The saves were imported.' : applied.error, back);
        },
      }, { label: 'No', onSelect: back }],
    });
  });
  document.body.appendChild(input);
  input.click();
}

registerSettingsEntries(({ back }) => [
  { id: 'export', label: 'Export Saves', onSelect: () => exportSaves(back('export')) },
  { id: 'import', label: 'Import Saves', onSelect: () => importSaves(back('import')) },
]);
