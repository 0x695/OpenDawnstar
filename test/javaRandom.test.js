import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JavaRandom } from '../src/javaRandom.js';

// Expected values are what java.util.Random prints for the same seeds.
test('nextInt() matches Java', () => {
  const rng = new JavaRandom(0);
  assert.equal(rng.nextInt(), -1155484576);
  assert.equal(rng.nextInt(), -723955400);
});

test('nextInt(bound) matches Java', () => {
  const rng = new JavaRandom(42);
  assert.deepEqual([1, 2, 3, 4, 5].map(() => rng.nextInt(10)), [0, 3, 8, 4, 0]);
});

test('nextDouble and nextBoolean match Java', () => {
  assert.equal(new JavaRandom(0).nextDouble(), 0.730967787376657);
  assert.equal(new JavaRandom(0).nextBoolean(), true);
});
