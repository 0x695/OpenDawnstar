// Fixed tables from the original game that are not in its .dat files.
// See docs/spec/world.md, sections 4 and 5.

// Difficulty tier of dungeon levels 2..37, in level order. Level 1 (camp) is tier 1.
export const TIER_BY_LEVEL = [
  1, 5, 9, 13, 14, 15, 22, 23, 24,      // 2..10
  2, 6, 10, 19, 20, 21, 31, 32, 33,     // 11..19
  3, 7, 11, 16, 17, 18, 28, 29, 30,     // 20..28
  4, 8, 12, 25, 26, 27, 34, 35, 36,     // 29..37
];

// Monster selection: row = tier - 1, column = bucket 0..3, value = 1-based
// monster type id. The original has a 37th row that no tier reaches.
export const MONSTER_TABLE = [
  [1, 2, 1, 3], [6, 7, 8, 6], [1, 2, 3, 1], [6, 7, 8, 7],
  [3, 4, 11, 12], [8, 9, 11, 12], [3, 4, 12, 13], [8, 9, 12, 13],
  [4, 5, 12, 13], [9, 10, 12, 13], [4, 5, 13, 14], [9, 10, 13, 14],
  [12, 13, 4, 5], [12, 13, 9, 10], [13, 14, 15, 16], [14, 15, 16, 17],
  [15, 16, 17, 18], [16, 17, 18, 21], [17, 18, 19, 26], [18, 19, 20, 21],
  [19, 20, 26, 27], [21, 22, 26, 27], [21, 22, 27, 28], [22, 23, 27, 28],
  [22, 23, 28, 29], [23, 24, 28, 29], [23, 24, 29, 30], [24, 25, 29, 30],
  [26, 27, 28, 31], [27, 28, 31, 32], [28, 29, 32, 33], [29, 30, 33, 34],
  [31, 32, 34, 35], [32, 33, 36, 37], [34, 35, 37, 38], [38, 39, 40, 35],
];

// R(10) results up to and including each limit fall in that bucket; above the
// last limit is bucket 3.
export const MONSTER_BUCKET_LIMITS = [4, 7, 9];

// Subtype of the gift item in a level's first chest, by tier - 1.
export const GIFT_SUBTYPE_BY_TIER = [
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 3, 3,
  1, 1, 3, 1, 3, 3, 1, 3, 3, 3, 3, 5,
  3, 5, 5, 3, 5, 5, 5, 5, 5, 5, 5, 5,
];

// Item category ("typeGroup" in itemsin.json) of gift items.
export const GIFT_CATEGORY = 11;

// Loot rolls: a best R(100) up to and including `limit` reads that column of
// the drop table; above the last limit reads LOOT_TOP_COLUMN.
export const LOOT_COLUMNS = [
  { limit: 64, column: 0 },
  { limit: 75, column: 1 },
  { limit: 90, column: 3 },
];
export const LOOT_TOP_COLUMN = 4;

export const SCROLL_ITEM_ID = 86;
export const SCROLL_COLUMN = 1;
export const SCROLL_SPELL_COLUMN = 2;

// Levels whose special room holds a champion instead of a camp portal.
export const CHAMPION_LEVELS = [3, 12, 21, 30];
