// The Monolith's numbers: run with the rest, node --test paquete/_tests/*.test.mjs paquete/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, GROUND, AUTO, BURST, SETTLED, cubes, throwOf, services, slots, assign, links } from '../scenes/06-monolith.layout.js';
import { fracture } from '../scenes/06-monolith.maps.js';
import { dash, crackAt } from '../scenes/06-monolith.js';
import { createSound } from '../scenes/06-monolith.sound.js';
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

// A stand-in for Web Audio that rejects what the real one would reject.
function audioGraph(log) {
  const param = () => ({
    value: 0,
    setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0); },
    linearRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); log.peak = Math.max(log.peak, v); },
    exponentialRampToValueAtTime(v, t) { assert.ok(v > 0 && Number.isFinite(t), `ramp to ${v}`); },
  });
  const node = () => ({ type: '', gain: param(), frequency: param(), Q: param(), connect: (to) => to, start() { log.voices++; }, stop() {} });
  const ctx = {
    currentTime: 0, sampleRate: 8000,
    createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node,
    createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
  };
  return { ctx, out: node() };
}

test('the sound: silent until the strike, then blows, burst and a working rhythm', () => {
  const log = { voices: 0, peak: 0 };
  const graph = audioGraph(log);
  const sound = createSound(services(list.length).map((s, i) => ({ ...s, delay: i / 60, depth: i % 7 })));
  const heard = [];
  for (let u = 0; u < 20; u += 1 / 60) {
    const before = log.voices;
    sound.play(graph, u, u >= AUTO ? AUTO : null);
    if (log.voices > before) heard.push(u);
  }
  assert.ok(heard[0] > AUTO, 'silent before the blow');
  assert.ok(log.voices > 100 && log.peak <= 0.7);
  // off, or a jump in time, plays nothing
  const n = log.voices;
  sound.play(null, 11, AUTO);
  sound.play(graph, 17, AUTO);
  assert.equal(log.voices, n);
});
