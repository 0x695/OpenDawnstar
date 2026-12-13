import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WALL, GATE, MONSTER, NEW_GAME_START, RETURN_POINT, FACING_DELTA,
  createWorld, entryPosition, flagsAt, levelName, levelSize, locate, savedPosition, step, viewFlags, worldChanges,
} from '../src/sim/world.js';
import { readData } from './helpers.js';

const monsters = readData('monstersin.json');
const data = {
  geom: readData('geomin.json'),
  monsters: monsters.names.map((name, i) => ({ name, stats: monsters.stats[i] })),
  items: readData('itemsin.json'),
  drops: readData('droppeditemsin.json'),
};
const levels = Array.from({ length: 37 }, (_, i) => i + 1);

test('camp exits lead to the four chains and back', () => {
  const exits = [
    [[9, -1], { level: 2, x: 17, y: 34 }, [17, 35], [9, 0]],
    [[19, 9], { level: 11, x: 0, y: 17 }, [-1, 17], [18, 9]],
    [[9, 19], { level: 20, x: 17, y: 0 }, [17, -1], [9, 18]],
    [[-1, 9], { level: 29, x: 34, y: 17 }, [35, 17], [0, 9]],
  ];
  for (const [[x, y], there, [bx, by], [cx, cy]] of exits) {
    assert.deepEqual(locate(data.geom, 1, x, y), there);
    assert.deepEqual(locate(data.geom, there.level, bx, by), { level: 1, x: cx, y: cy });
  }
});

test('every open edge leads to floor that leads back', () => {
  const world = createWorld(data);
  let crossings = 0;
  for (const level of levels) {
    const size = levelSize(level);
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        if (world.level(level).tiles[x][y] & WALL) continue;
        for (const [dx, dy] of Object.values(FACING_DELTA)) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < size && ny >= 0 && ny < size) continue;
          const there = locate(data.geom, level, nx, ny);
          assert.ok(there, `level ${level} ${x},${y}`);
          assert.equal(world.level(there.level).tiles[there.x][there.y] & WALL, 0);
          const back = locate(data.geom, there.level, there.x - dx, there.y - dy);
          assert.deepEqual(back, { level, x, y });
          crossings++;
        }
      }
    }
  }
  // Four camp links and four chains of eight links, each walked both ways.
  assert.equal(crossings, 72);
});

test('walking north out of camp arrives in level 2 and keeps the facing', () => {
  const world = createWorld(data);
  const result = step(world, { level: 1, x: 9, y: 0, facing: 1 });
  assert.deepEqual(result, { kind: 'move', pos: { level: 2, x: 17, y: 34, facing: 1 } });
  assert.equal(levelName(2), 'North Creek');
  assert.equal(levelName(37), 'Ice Council 3');
});

test('the view sees across borders, with a gate by the camp', () => {
  const world = createWorld(data);
  assert.equal(viewFlags(world, 1, 9, -1), 0);
  assert.equal(viewFlags(world, 1, 9, -2), GATE);
  assert.equal(viewFlags(world, 2, 17, 36), GATE);
  assert.equal(viewFlags(world, 2, 35, 17), viewFlags(world, 3, 0, 17));
  assert.equal(viewFlags(world, 1, -1, -1), WALL);
});

test('champions stand in their levels and not in camp', () => {
  const world = createWorld(data);
  const found = levels.flatMap((level) => world.level(level).npcs
    .filter((n) => n.type === 'champion').map((n) => [level, n.name, n.x, n.y]));
  assert.deepEqual(found, [
    [3, 'Alhavara', 24, 19], [12, 'Beatrice', 17, 23], [21, 'Chung', 26, 15], [30, 'Delacroix', 16, 6],
  ]);
});

test('a camp portal returns to camp and marks the spot', () => {
  const world = createWorld(data);
  // Level 2's portal at (17,24) also holds a chest, which comes first.
  const beside = { level: 2, x: 17, y: 25, facing: 1 };
  const first = step(world, beside);
  assert.equal(first.kind, 'chest');
  first.chest.opened = true;
  assert.deepEqual(step(world, beside), {
    kind: 'portal', pos: { ...RETURN_POINT }, mark: { level: 2, x: 17, y: 24, facing: 1 },
  });
});

test('kills and chests are kept for every level', () => {
  const world = createWorld(data);
  world.level(5).monsters[0].alive = false;
  world.level(9).chests[2].opened = true;
  const changes = JSON.parse(JSON.stringify(worldChanges(world)));
  assert.deepEqual(changes, { 5: { dead: ['m0'], opened: [] }, 9: { dead: [], opened: ['c2'] } });

  const again = createWorld(data, changes);
  assert.deepEqual(worldChanges(again), changes, 'levels not visited are not forgotten');
  const { x, y } = again.level(5).monsters[0];
  assert.equal(flagsAt(again, 5, x, y) & MONSTER, 0);
  assert.equal(again.level(9).chests[2].opened, true);
});

test('arrival points are walkable, and bad saved positions are replaced', () => {
  const world = createWorld(data);
  for (const pos of [NEW_GAME_START, RETURN_POINT, ...levels.map((l) => entryPosition(data.geom, l))]) {
    assert.equal(flagsAt(world, pos.level, pos.x, pos.y) & (WALL | MONSTER), 0, `level ${pos.level}`);
  }
  assert.deepEqual(savedPosition(world, { level: 1, pos: null }), { ...RETURN_POINT });
  assert.deepEqual(savedPosition(world, { level: 4, pos: { x: 0, y: 0 } }), entryPosition(data.geom, 4));
  assert.deepEqual(savedPosition(world, { level: 1, pos: { x: 9, y: 3, facing: 3 } }), { level: 1, x: 9, y: 3, facing: 3 });
});
