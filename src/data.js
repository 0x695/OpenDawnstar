let charData = null;
let helpSections = null;
let monsterData = null;
let itemData = null;
let spellData = null;
let npcStringsData = null;
let geomData = null;
let dropData = null;

export async function loadCharData() {
  if (charData) return charData;
  const res = await fetch('assets/data/charin.json');
  charData = await res.json();
  return charData;
}

export async function loadHelpSections() {
  if (helpSections) return helpSections;
  const res = await fetch('assets/data/help_sections.json');
  helpSections = await res.json();
  return helpSections;
}

export async function loadMonsterData() {
  if (monsterData) return monsterData;
  const res = await fetch('assets/data/monstersin.json');
  const raw = await res.json();
  monsterData = raw.names.map((name, i) => ({ name, stats: raw.stats[i] }));
  return monsterData;
}

export async function loadItemData() {
  if (itemData) return itemData;
  const res = await fetch('assets/data/itemsin.json');
  itemData = await res.json();
  return itemData;
}

export async function loadSpellData() {
  if (spellData) return spellData;
  const res = await fetch('assets/data/spellsin.json');
  spellData = await res.json();
  return spellData;
}

export async function loadNpcStrings() {
  if (npcStringsData) return npcStringsData;
  const res = await fetch('assets/data/npcstrings.json');
  npcStringsData = await res.json();
  return npcStringsData;
}

export async function loadGeomData() {
  if (geomData) return geomData;
  const res = await fetch('assets/data/geomin.json');
  geomData = await res.json();
  return geomData;
}

export async function loadDropData() {
  if (dropData) return dropData;
  const res = await fetch('assets/data/droppeditemsin.json');
  dropData = await res.json();
  return dropData;
}
