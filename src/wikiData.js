// Sourced from https://en.uesp.net/wiki/Dawnstar:Character_Creation: race,
// starting gear and spells by name, for the creation screens. What a character
// really starts with comes from charin.json and the rules in sim/.

export const CLASS_STATS = {
  Barbarian:  { race: 'Nord',     str: 50, int: 30, wil: 50, agi: 30, spd: 40, end: 40, per: 30, luc: 40,
    armor: 'Padded Cloth', weapon: 'Hatchet', spells: [] },
  Battlemage: { race: 'Breton',   str: 40, int: 50, wil: 50, agi: 30, spd: 30, end: 30, per: 40, luc: 40,
    armor: 'Padded Cloth', weapon: 'Club', spells: ['Damage', 'Heal Wound'] },
  Knight:     { race: 'Redguard', str: 50, int: 30, wil: 30, agi: 40, spd: 40, end: 50, per: 30, luc: 40,
    armor: 'Worn Cuirass', weapon: 'Club', spells: [] },
  Nightblade: { race: 'Wood Elf', str: 30, int: 40, wil: 30, agi: 50, spd: 50, end: 30, per: 40, luc: 40,
    armor: 'Padded Cloth', weapon: 'Dagger', spells: ['Paralyze'] },
  Rogue:      { race: 'Nord',     str: 50, int: 30, wil: 40, agi: 30, spd: 40, end: 50, per: 30, luc: 40,
    armor: 'Worn Cuirass', weapon: 'Broadsword', spells: [] },
  Sorcerer:   { race: 'High Elf', str: 30, int: 50, wil: 40, agi: 40, spd: 40, end: 30, per: 40, luc: 40,
    armor: 'Padded Cloth', weapon: 'Dagger', spells: ['Frenzy', 'Daedric Weapon', 'Damage'] },
  Spellsword: { race: 'High Elf', str: 30, int: 50, wil: 40, agi: 40, spd: 30, end: 40, per: 40, luc: 40,
    armor: 'Worn Cuirass', weapon: 'Broadsword', spells: ['Frenzy', 'Damage'] },
};

// Starting skills per class (also sourced from the same page).
export const CLASS_SKILLS = {
  Barbarian:  { Axe: 4, 'Blunt Weapon': 2, 'Light Armor': 4 },
  Battlemage: { 'Blunt Weapon': 2, Destruction: 4, Restoration: 3, Speechcraft: 1 },
  Knight:     { 'Blunt Weapon': 4, 'Heavy Armor': 3, 'Long Blade': 1, Speechcraft: 2 },
  Nightblade: { Illusion: 4, 'Light Armor': 2, 'Long Blade': 1, 'Short Blade': 3 },
  Rogue:      { 'Blunt Weapon': 2, 'Heavy Armor': 3, 'Light Armor': 1, 'Long Blade': 4 },
  Sorcerer:   { Alteration: 2, Conjuration: 4, Destruction: 3, Speechcraft: 1 },
  Spellsword: { Alteration: 4, Destruction: 2, 'Light Armor': 1, 'Long Blade': 3 },
};
