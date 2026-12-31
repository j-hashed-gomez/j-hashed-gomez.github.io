// The Monolith's numbers: run with the rest, node --test paquete/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, GROUND, AUTO, BURST, SETTLED, cubes, throwOf, services, slots, assign, links } from '../scenes/06-monolith.layout.js';
import { fracture } from '../scenes/06-monolith.maps.js';
import { dash, crackAt } from '../scenes/06-monolith.js';
import { STAGES, OUT } from '../core/timeline.js';

const list = cubes();

test('the block is exactly its cubes, hundreds of them', () => {
  assert.ok(list.length > 500 && list.length < 1100, String(list.length));
  const volume = list.reduce((a, c) => a + c.size ** 3, 0);
  assert.equal(volume, BLOCK.w * BLOCK.h * BLOCK.d);
  for (const { p, size } of list) {
    assert.ok(Math.abs(p[0]) + size / 2 <= BLOCK.w / 2 && p[1] - size / 2 >= GROUND - 1e-9 && p[2] + size / 2 <= BLOCK.front);
  }
});

test('every cube has one place, on screens of both shapes, and no two share it', () => {
  for (const portrait of [false, true]) {
    const groups = services(list.length, portrait);
    assert.equal(groups.reduce((a, s) => a + s.n, 0), list.length);
    const places = assign(list, slots(groups));
    assert.equal(new Set(places.map((s) => s.p.join())).size, list.length);
  }
});

test('the services are one connected system', () => {
  const groups = services(list.length);
  const { gate, links: edges } = links(groups);
  const reached = new Set([gate]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { a, b } of edges) if (reached.has(a) && !reached.has(b)) { reached.add(b); grew = true; }
  }
  assert.equal(reached.size, groups.length);
});

test('nothing is thrown into the ground', () => {
  throwOf(list).forEach((t, i) => assert.ok(list[i].p[1] + t.v[1] / 2.3 > GROUND, `cube ${i}`));
});

test('left alone it has settled well before the scene is left', () => {
  assert.ok(AUTO + BURST + SETTLED < STAGES[5].dur - OUT - 2);
});

test('the blow is deterministic and leaves the cube where it was', () => {
  assert.deepEqual(dash(0), [0, 0, 0]);
  assert.deepEqual(dash(BURST + 2), [0, 0, 0]);
  assert.deepEqual(dash(1.3), dash(1.3));
  assert.equal(crackAt(0.2).heat, 0);
  assert.ok(crackAt(1.5).grow < crackAt(2.6).grow);
  const a = fracture(6), b = fracture(6);
  assert.deepEqual(a.data, b.data);
});
