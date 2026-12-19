import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { computeVisibility, nearLayers, SLOTS, NPC_LOOKS } from '../src/sim/visibility.js';
import { createWorld, WALL, FACING_DELTA } from '../src/sim/world.js';
import { readData } from './helpers.js';

const monsters = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsters.names.map((name, i) => ({ name, stats: monsters.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
};

// Level 5 cleared to open floor, seen from its middle.
function room(facing = 1) {
  const world = createWorld(data);
  const level = world.level(5);
  level.tiles = level.tiles.map((column) => column.map(() => 0));
  level.monsters = [];
  level.chests = [];
  level.npcs = [];
  const pos = { level: 5, x: 17, y: 17, facing };
  const tile = (slot) => {
    const [lateral, depth] = SLOTS[slot];
    const [fx, fy] = FACING_DELTA[facing];
    return { x: pos.x + fx * depth - fy * lateral, y: pos.y + fy * depth + fx * lateral };
  };
  const monster = (slot, typeIdx = 1) => level.monsters.push({ ...tile(slot), typeIdx, hp: 5, alive: true });
  const chest = (slot) => level.chests.push({ ...tile(slot), opened: false });
  const wall = (slot) => { const { x, y } = tile(slot); level.tiles[x][y] = WALL; };
  return { world, level, pos, tile, monster, chest, wall };
}

const places = (view) => view.sprites.map((s) => [s.slot, s.image, s.x, s.y]);
const states = (view, state) => view.slots.filter((s) => s.state === state).map((s) => s.slot);

test('right is to the right in every facing', () => {
  assert.deepEqual(room(1).tile(6), { x: 18, y: 15 });
  assert.deepEqual(room(2).tile(6), { x: 19, y: 18 });
  assert.deepEqual(room(3).tile(6), { x: 16, y: 19 });
  assert.deepEqual(room(4).tile(6), { x: 15, y: 16 });
});

test('objects draw far to near at the original coordinates', () => {
  for (const facing of [1, 2, 3, 4]) {
    const r = room(facing);
    r.chest(8);
    r.monster(12, 30);
    r.chest(4);
    r.monster(5, 12);
    r.chest(1);
    const view = computeVisibility(r.world, r.pos, { bags: [r.tile(10), r.tile(6)] });
    assert.deepEqual(places(view), [
      [8, 'chestfarclosed.png', 10, 87],
      [10, 'bagsmall.png', 84, 87],
      [12, 'ice_far.png', 146, 44],
      [4, 'chestmidclosed.png', 14, 97],
      [5, 'trollmid.png', 62, 38],
      [6, 'bagmid.png', 142, 105],
      [1, 'chestnearclosed.png', 60, 110],
    ]);
    assert.equal(view.seenMonsters.length, 2);
    assert.equal(view.monsterInView, true);
  }
});

test('one object per slot: monster, chest, bag', () => {
  const r = room();
  r.chest(1);
  r.monster(1);
  assert.equal(computeVisibility(r.world, r.pos, { bags: [r.tile(1)] }).slots[1].kind, 'monster');
  r.level.monsters[0].hp = 0;
  assert.equal(computeVisibility(r.world, r.pos, { bags: [r.tile(1)] }).slots[1].kind, 'chest');
  r.level.chests[0].opened = true;
  const view = computeVisibility(r.world, r.pos, { bags: [r.tile(1)] });
  assert.deepEqual(places(view), [[1, 'baglarge.png', 60, 124]]);
  assert.equal(view.monsterInView, false);
});

test('monsters do not occlude, walls do', () => {
  const r = room();
  r.monster(1);
  r.monster(10);
  assert.equal(computeVisibility(r.world, r.pos).seenMonsters.length, 2);

  r.wall(1);
  const view = computeVisibility(r.world, r.pos);
  assert.deepEqual(states(view, 'wall'), [1]);
  assert.deepEqual(states(view, 'occluded'), [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(view.sprites, []);
});

test('occlusion cascades in slot order only', () => {
  const hidden = (slot) => {
    const r = room();
    r.wall(slot);
    return states(computeVisibility(r.world, r.pos), 'occluded');
  };
  assert.deepEqual(hidden(0), [4, 8, 9]);
  assert.deepEqual(hidden(2), [6, 11, 12]);
  // 6 and 9 are hidden before their turn, so they take 12 and 8 with them.
  assert.deepEqual(hidden(5), [4, 6, 8, 9, 10, 11, 12]);
  assert.deepEqual(hidden(10), [9, 11, 12]);
});

test('walls are read across a border, objects are not', () => {
  const world = createWorld(data);
  const view = computeVisibility(world, { level: 1, x: 9, y: 1, facing: 1 });
  assert.equal(view.slots[5].state, 'empty');
  assert.equal(view.slots[10].state, 'empty', 'the gate seen from camp is not a wall');
  assert.equal(view.slots[9].state, 'occluded');
  world.level(2).monsters.push({ x: 17, y: 34, typeIdx: 1, hp: 5 });
  assert.deepEqual(computeVisibility(world, { level: 1, x: 9, y: 1, facing: 1 }).seenMonsters, []);
});

test('an NPC ahead is drawn as a layered portrait, further off whole', () => {
  const world = createWorld(data);
  // Eustacia stands at (12,6).
  const near = computeVisibility(world, { level: 1, x: 13, y: 6, facing: 4 });
  assert.equal(near.npcAhead.id, 'eustacia');
  assert.equal(near.slots[1].kind, 'npc');
  assert.deepEqual(near.sprites.filter((s) => s.slot === null).map((s) => [s.image, s.x, s.y, s.frame]), [
    ['ban_fem_body.png', 43, 49, 0],
    ['ban_fem_heads.png', 61, 57, 1],
    ['ban_fem_gloves.png', 43, 129, 0],
  ]);

  const r = room();
  r.level.npcs = [{ ...r.tile(5), dialogueGroup: 5 }, { ...r.tile(9), dialogueGroup: 7 }];
  const view = computeVisibility(r.world, r.pos);
  assert.deepEqual(places(view), [[9, 'ban_male_far.png', 44, 44], [5, 'ban_fem_mid.png', 62, 38]]);
  assert.equal(view.npcAhead, null);
});

test('every near figure uses images that exist', () => {
  const layers = [
    ...Array.from({ length: 42 }, (_, i) => nearLayers(i + 1)),
    ...NPC_LOOKS.map(([type, head]) => nearLayers(type, head)),
  ].flat();
  for (const { image, frame, frames } of layers) {
    assert.ok(existsSync(new URL(`../assets/img/${image}`, import.meta.url)), image);
    assert.ok(frame < frames, image);
  }
  assert.deepEqual(nearLayers(42).map((l) => [l.image, l.x, l.y, l.frame]), [['wardenbody.png', 33, 48, 1]]);
  assert.deepEqual(nearLayers(34).map((l) => l.image), ['icebody.png', 'icepole.png', 'icebreastplate.png']);
});

test('on request, objects past a border are placed too', () => {
  const world = createWorld(data);
  const level = world.level(2);
  level.monsters = [{ x: 17, y: 34, typeIdx: 1, hp: 5, alive: true }];
  const view = computeVisibility(world, { level: 1, x: 9, y: 0, facing: 1 }, { acrossBorders: true });
  assert.equal(view.slots[1].kind, 'monster');
  assert.equal(view.monsterInView, true);
});
