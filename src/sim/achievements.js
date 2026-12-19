// Achievements of this port (Phase 2; not in the original). Pure rules: the
// runtime (src/achievements.js) feeds events in and stores the result.
//
// stats is the running record, kept across characters:
//   { kills, deaths, siegeDeaths, shops: [ids], befriended, cleared: [levels] }
// Events given to record():
//   { type: 'monsterDied', cleared: level | null }  cleared: the level now empty
//   { type: 'death', siege: boolean }
//   { type: 'shopBuy', shop: id }
//   { type: 'befriend' }                            a successful Befriend
// check functions read ctx = { stats, player, quest }.

export const SHOP_IDS = ['npc0', 'npc1', 'npc2', 'npc3'];

export const createStats = () => ({
  kills: 0, deaths: 0, siegeDeaths: 0, shops: [], befriended: 0, cleared: [],
});

// Returns stats updated by one event; the input is not changed.
export function record(stats, event) {
  const next = { ...createStats(), ...stats, shops: [...(stats.shops || [])], cleared: [...(stats.cleared || [])] };
  switch (event.type) {
    case 'monsterDied':
      next.kills++;
      if (event.cleared != null && !next.cleared.includes(event.cleared)) next.cleared.push(event.cleared);
      break;
    case 'death':
      next.deaths++;
      if (event.siege) next.siegeDeaths++;
      break;
    case 'shopBuy':
      if (!next.shops.includes(event.shop)) next.shops.push(event.shop);
      break;
    case 'befriend':
      next.befriended++;
      break;
    default:
  }
  return next;
}

export const ACHIEVEMENTS = [
  { id: 'firstBlood', name: 'First Blood', description: 'Kill a monster.', check: ({ stats }) => stats.kills >= 1 },
  { id: 'slayer', name: 'Slayer', description: 'Kill 100 monsters.', check: ({ stats }) => stats.kills >= 100 },
  { id: 'level5', name: 'Seasoned', description: 'Reach character level 5.', check: ({ player }) => (player?.level ?? 0) >= 5 },
  { id: 'level10', name: 'Veteran', description: 'Reach character level 10.', check: ({ player }) => (player?.level ?? 0) >= 10 },
  { id: 'clearDungeon', name: 'Spring Cleaning', description: 'Kill every monster in one dungeon.', check: ({ stats }) => stats.cleared.length >= 1 },
  { id: 'clearFive', name: 'Exterminator', description: 'Clear five different dungeons.', check: ({ stats }) => stats.cleared.length >= 5 },
  { id: 'befriend', name: 'Friend of Champions', description: 'Win a champion over with Befriend.', check: ({ stats }) => stats.befriended >= 1 },
  { id: 'shops', name: 'Window Shopper', description: 'Buy something from every shop in camp.', check: ({ stats }) => SHOP_IDS.every((id) => stats.shops.includes(id)) },
  {
    id: 'rightAccusation', name: 'Sharp Eye', description: 'Accuse the right traitor.',
    check: ({ quest }) => quest?.accused != null && quest.accused === quest.traitor,
  },
  { id: 'victory', name: 'Dawnstar Saved', description: 'Win the game.', check: ({ quest }) => quest?.ended === 'victory' },
  {
    id: 'flawless', name: 'Unbroken', description: 'Win the game without dying during the siege.',
    check: ({ stats, quest }) => quest?.ended === 'victory' && stats.siegeDeaths === 0,
  },
  { id: 'death', name: 'Not Quite Dead', description: 'Die once.', check: ({ stats }) => stats.deaths >= 1 },
];

// Ids of the achievements that now pass and are not yet in unlocked.
export function evaluate(ctx, unlocked = {}) {
  const full = { ...ctx, stats: { ...createStats(), ...ctx.stats } };
  return ACHIEVEMENTS.filter((a) => !unlocked[a.id] && a.check(full)).map((a) => a.id);
}
