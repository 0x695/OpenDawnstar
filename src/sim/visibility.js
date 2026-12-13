// What the first-person view shows: the 13 visible-object slots, occlusion and
// the sprites to draw, in the original's 176x208 screen space
// (docs/spec/realtime.md, section 12). Walls and floor are not covered here.
// Pure: nothing is mutated.
//
// computeVisibility(world, pos, { bags, acrossBorders })
//   world = createWorld() from world.js
//   pos   = { level, x, y, facing }        // facing 1 N, 2 E, 3 S, 4 W
//   bags  = [{ x, y, id? }]                // dropped bags of pos.level
//   monsters, chests and NPCs come from world.level(pos.level); a monster needs
//   { x, y, hp, typeIdx or type } and counts unless alive is false or hp <= 0.
//   acrossBorders also places those past a level border. The original does not;
//   the game asks for it so that a target across a border can be seen.
//
// returns {
//   slots,          // 13 x { slot, lateral, depth, state, kind, object }
//                   //   lateral: + is to the right; depth: 1 near .. 3 far
//                   //   state: 'wall' | 'occluded' | 'empty' | 'object'
//                   //   kind: null | 'monster' | 'chest' | 'bag' | 'npc'
//   sprites,        // draw in array order:
//                   //   { slot, kind, object, image, x, y, frame, frames }
//                   //   image: file in assets/img, a horizontal strip of
//                   //   `frames` frames; (x, y) is its top left corner;
//                   //   slot is null for the NPC portrait
//   seenMonsters,   // monsters placed in a slot: mark them for the minimap
//   monsterInView,  // true refuses camping
//   npcAhead,       // the NPC directly in front (portrait shown), or null
// }

import {
  viewFlags, lookAhead, locate, monsterAt, chestAt, npcAt, WALL, FACING_DELTA,
} from './world.js';

// [lateral, depth] by slot index.
export const SLOTS = [
  [-1, 1], [0, 1], [1, 1],
  [-2, 2], [-1, 2], [0, 2], [1, 2], [2, 2],
  [-2, 3], [-1, 3], [0, 3], [1, 3], [2, 3],
];
// Only these can hold an object.
const OBJECT_SLOTS = [1, 4, 5, 6, 8, 9, 10, 11, 12];

// A wall or occluded source hides its targets. Applied in this order.
const OCCLUSION = [
  [0, [4, 8, 9]],
  [1, [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  [2, [6, 11, 12]],
  [3, [8]],
  [4, [8, 9]],
  [5, [9, 10, 11, 4, 6]],
  [6, [11, 12]],
  [7, [12]],
  [9, [8]],
  [10, [9, 11]],
  [11, [12]],
];

const DRAW_ORDER = [8, 9, 10, 11, 12, 4, 5, 6, 1];

const MID_X = { monster: [10, 62, 112], chest: [14, 68, 125], bag: [14, 73, 142] };
const FAR_MONSTER_X = [10, 44, 79, 112, 146];
const FAR_OBJECT_X = [10, 46, 84, 120, 156];

// Whole images for monsters at a distance, by monster type range.
const FAMILIES = [
  { upTo: 5, mid: 'ban_male_mid.png', far: 'ban_male_far.png' },
  { upTo: 10, mid: 'ban_fem_mid.png', far: 'ban_fem_far.png' },
  { upTo: 25, mid: 'trollmid.png', far: 'trollfar.png' },
  { upTo: 40, mid: 'ice_mid.png', far: 'ice_far.png' },
  { upTo: 42, mid: 'wardenmid.png', far: 'wardenfar.png' },
];
const family = (type) => FAMILIES.find((f) => type <= f.upTo);

const MALE_NPCS = [0, 1, 7, 8];
// NPC id -> [monster type whose parts it wears, head frame]
export const NPC_LOOKS = [
  [1, 2], [4, 1], [7, 0], [6, 2], [8, 1], [9, 0], [10, 2], [2, 0], [3, 2],
];

// Near (layered) figures: body, head, then up to four extras at [dx, dy, file],
// all offsets from the body's corner.
const RIGS = [
  { // types 1-5
    x: 43, y: 48,
    body: ['ban_male_body.png', 2], head: [23, 7, 'ban_male_heads.png', 3],
    extras: [[0, 64, 'ban_male_gloves.png'], [18, 27, 'ban_male_neck.png'], [24, 19, 'ban_male_mask.png']],
  },
  { // types 6-10
    x: 43, y: 49,
    body: ['ban_fem_body.png', 2], head: [18, 8, 'ban_fem_heads.png', 3],
    extras: [[3, 84, 'ban_fem_mask.png'], [17, 24, 'ban_fem_knife.png'], [0, 80, 'ban_fem_gloves.png']],
  },
  { // types 11-25
    x: 37, y: 50,
    body: ['trollbody.png', 3], head: null, extras: [],
  },
  { // types 26-40
    x: 40, y: 50,
    body: ['icebody.png', 3], head: null,
    extras: [[9, 29, 'icepole.png'], [11, 0, 'icebreastplate.png'], [41, 41, 'iceshield.png']],
  },
];
const rigFor = (type) => RIGS[type <= 5 ? 0 : type <= 10 ? 1 : type <= 25 ? 2 : 3];

// By monster type 1..40: body frame, head frame.
const FRAMES = [
  '00', '10', '01', '12', '02', '01', '11', '02', '12', '02',
  '00', '10', '00', '10', '00', '20', '00', '20', '00', '20',
  '10', '20', '10', '20', '20', '00', '10', '00', '10', '00',
  '20', '00', '20', '00', '20', '10', '20', '10', '20', '10',
];
// By monster type: which of the rig's extras it wears.
function extrasFor(type) {
  if (type <= 10) {
    return [[], [0, 1], [2], [0], [0, 1, 2], [], [0], [2], [1], [0, 1]][type - 1];
  }
  if (type <= 25) return [];
  return type <= 33 ? [0, 2] : [0, 1];
}

const WARDEN_AT = { x: 33, y: 48 };

// The layers of a close-up figure, back to front.
export function nearLayers(type, headFrame = null) {
  const layer = (image, x, y, frame = 0, frames = 1) => ({ image, x, y, frame, frames });
  if (type >= 41) return [layer('wardenbody.png', WARDEN_AT.x, WARDEN_AT.y, type === 41 ? 0 : 1, 2)];
  const rig = rigFor(type);
  const [bodyFrame, ownHead] = [...FRAMES[type - 1]].map(Number);
  const layers = [layer(rig.body[0], rig.x, rig.y, bodyFrame, rig.body[1])];
  if (rig.head) {
    const [dx, dy, image, frames] = rig.head;
    layers.push(layer(image, rig.x + dx, rig.y + dy, headFrame ?? ownHead, frames));
  }
  for (const i of extrasFor(type)) {
    const [dx, dy, image] = rig.extras[i];
    layers.push(layer(image, rig.x + dx, rig.y + dy));
  }
  return layers;
}

function spritesFor({ slot, depth, kind, object }) {
  const one = (image, x, y) => [{ slot, kind, object, image, x, y, frame: 0, frames: 1 }];
  const type = kind === 'monster' ? object.typeIdx ?? object.type : null;
  const male = kind === 'npc' && MALE_NPCS.includes(object.dialogueGroup);

  if (depth === 1) {
    if (kind === 'chest') return one('chestnearclosed.png', 60, 110);
    if (kind === 'bag') return one('baglarge.png', 60, 124);
    if (kind === 'monster') return nearLayers(type).map((l) => ({ slot, kind, object, ...l }));
    return []; // an NPC up close is the portrait
  }
  const mid = depth === 2;
  const column = slot - (mid ? 4 : 8);
  if (kind === 'chest') {
    return mid ? one('chestmidclosed.png', MID_X.chest[column], 97)
      : one('chestfarclosed.png', FAR_OBJECT_X[column], 87);
  }
  if (kind === 'bag') {
    return mid ? one('bagmid.png', MID_X.bag[column], 105)
      : one('bagsmall.png', FAR_OBJECT_X[column], 87);
  }
  const looks = kind === 'monster' ? family(type) : FAMILIES[male ? 0 : 1];
  return mid ? one(looks.mid, MID_X.monster[column], 38)
    : one(looks.far, FAR_MONSTER_X[column], 44);
}

// Tile `depth` ahead of pos and `lateral` to the right of it.
function offset(pos, lateral, depth) {
  const [fx, fy] = FACING_DELTA[pos.facing];
  return [pos.x + fx * depth - fy * lateral, pos.y + fy * depth + fx * lateral];
}

export function computeVisibility(world, pos, { bags = [], acrossBorders = false } = {}) {
  const level = world.level(pos.level);
  const slots = SLOTS.map(([lateral, depth], slot) => {
    const [x, y] = offset(pos, lateral, depth);
    const state = viewFlags(world, pos.level, x, y) & WALL ? 'wall' : 'empty';
    return { slot, lateral, depth, state, kind: null, object: null };
  });

  for (const [source, targets] of OCCLUSION) {
    const { state } = slots[source];
    if (state !== 'wall' && state !== 'occluded') continue;
    for (const target of targets) slots[target].state = 'occluded';
  }

  // Objects come from the current level only; the first of a slot wins.
  const groups = [
    ['monster', level.monsters.filter((m) => m.alive !== false && m.hp > 0)],
    ['chest', level.chests.filter((c) => !c.opened)],
    ['bag', bags],
    ['npc', level.npcs],
  ];
  for (const [kind, objects] of groups) {
    for (const object of objects) {
      const slot = OBJECT_SLOTS.find((i) => {
        const [x, y] = offset(pos, ...SLOTS[i]);
        return x === object.x && y === object.y;
      });
      if (slot === undefined || slots[slot].state !== 'empty') continue;
      Object.assign(slots[slot], { state: 'object', kind, object });
    }
  }

  if (acrossBorders) {
    for (const i of OBJECT_SLOTS) {
      if (slots[i].state !== 'empty') continue;
      const there = locate(world.data.geom, pos.level, ...offset(pos, ...SLOTS[i]));
      if (!there || there.level === pos.level) continue;
      const found = [['monster', monsterAt], ['chest', chestAt], ['npc', npcAt]]
        .map(([kind, at]) => [kind, at(world, there)])
        .find(([, object]) => object);
      if (found) Object.assign(slots[i], { state: 'object', kind: found[0], object: found[1] });
    }
  }

  const sprites = DRAW_ORDER.map((i) => slots[i])
    .filter((s) => s.state === 'object')
    .flatMap(spritesFor);

  // The portrait follows the tile ahead, even across a border.
  const npcAhead = lookAhead(world, pos).npc ?? null;
  if (npcAhead) {
    const [type, head] = NPC_LOOKS[npcAhead.dialogueGroup];
    sprites.push(...nearLayers(type, head)
      .map((l) => ({ slot: null, kind: 'npc', object: npcAhead, ...l })));
  }

  const seenMonsters = slots.filter((s) => s.kind === 'monster').map((s) => s.object);
  return {
    slots, sprites, seenMonsters, monsterInView: seenMonsters.length > 0, npcAhead,
  };
}
