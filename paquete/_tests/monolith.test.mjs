// The Monolith's numbers: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK, GROUND, STRIKE, AUTO, FIRST, SECOND, BURST, ORDER, TRAVEL, SETTLED, WAVES, SKEW, LAYERS,
  cubes, skew, throwOf, services, slots, assign, links, snaps, replicas, route, asked, folds,
  BEAT, LEAVE, SPREAD, FORM, PEEL, LAY, CARRY, SWAP, BUILT, EARLIEST, STEP, REBORN, kinds, victim, named, dieAt, namesAt,
} from '../scenes/06-monolith.layout.js';
import { fracture, seams } from '../scenes/06-monolith.maps.js';
import { dash, crackAt, impact, squash } from '../scenes/06-monolith.js';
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

test('the block splits only along the edges of its own cubes', () => {
  const corners = [...seams(list).values()].map(({ p }) => { const d = skew(...p); return [p[0] + d[0], p[1] + d[1]]; });
  const near = ([x, y]) => corners.some((c) => Math.hypot(c[0] - x, c[1] - y) < 0.2);
  const { lines } = fracture(6, list);
  // every seam is laid in two halves; the first is the spoke from the blow itself
  let ends = 0, total = 0;
  for (const [a, b] of lines) { total += 1; if (near(a) || near(b) || Math.hypot(a[0] - STRIKE[0], a[1] - STRIKE[1]) < 0.1) ends += 1; }
  assert.equal(ends, total);
  for (const { p, size } of list) assert.ok(size / 2 > SKEW / 2 && Math.abs(skew(p[0], p[1])[0]) <= SKEW);
});

test('each blow holds the picture and then catches up', () => {
  for (const at of [FIRST, SECOND]) {
    assert.ok(impact(at + 0.09) - at < 0.01, 'held for three frames');
    assert.ok(Math.abs(impact(at + 0.55) - (at + 0.55)) < 1e-9, 'caught up');
    assert.notDeepEqual(squash(at + 0.02), [1, 1]);
  }
  let last = -1;
  for (let tau = 0; tau < 4; tau += 1 / 120) { const now = impact(tau); assert.ok(now >= last); last = now; }
  assert.deepEqual(squash(BURST), [1, 1]);
});

test('the system has a shape, takes it in waves and closes one link at a time', () => {
  for (const portrait of [false, true]) {
    const groups = services(list.length, portrait);
    const net = links(groups);
    assert.equal(net.hubs.length, 5);
    assert.ok(net.hubs.every((h) => groups[h].depth === 1 && groups[h].parent === net.gate));
    assert.deepEqual([...new Set(groups.map((s) => s.wave))].sort(), [...Array(WAVES).keys()]);
    const at = snaps(groups, net.links);
    const sorted = [...at].sort((a, b) => a - b);
    sorted.slice(1).forEach((t, i) => assert.ok(t - sorted[i] >= 0.045 - 1e-9));
    net.links.forEach((l, i) => assert.ok(at[i] >= ORDER + Math.max(groups[l.a].delay, groups[l.b].delay) + TRAVEL));
    for (let k = 0; k < 60; k++) assert.equal(route(groups, asked(k, groups, net.hubs))[0], net.gate);
  }
});

test('services grow by new replicas, and every cube ends in a layer of the next world', () => {
  const groups = services(list.length);
  const net = links(groups);
  const places = assign(list, slots(groups));
  const born = replicas(groups, net.hubs);
  assert.ok(born.length > 8 && born.every((b) => net.hubs.includes(b.service) && b.at > SETTLED));
  assert.equal(new Set([...places, ...born].map((s) => s.p.map((v) => v.toFixed(2)).join())).size, list.length + born.length);
  const to = folds(groups, places);
  assert.equal(to.filter(Boolean).length, list.length);
  assert.ok(to.every((t) => t.p[1] === LAYERS[t.layer].y));
  // a service is not torn apart: all of it goes to the same layer
  groups.forEach((_, i) => assert.equal(new Set(places.map((p, k) => (p.service === i ? to[k].layer : null)).filter((x) => x !== null)).size, 1));
});

test('the handover: services leave in turn, from the lowest layer up, and are laid before the next world takes over', () => {
  const groups = services(list.length);
  const places = assign(list, slots(groups));
  const to = folds(groups, places);
  // the beat that ends the ordering comes before anything leaves
  assert.ok(AUTO + BURST + BEAT < LEAVE);
  assert.ok(to.form.every((t) => t >= LEAVE && t <= LEAVE + SPREAD));
  // every rank is complete before it moves on, and no two services share a place in one
  assert.ok(LEAVE + SPREAD + FORM <= PEEL + 0.3 && to.go.every((t) => t >= PEEL && t + LAY <= BUILT + 1e-9));
  assert.equal(new Set(to.rank.map((p) => p.join())).size, groups.length);
  // built, then carried to its own anchor, then handed over, all while this scene is still drawn
  assert.ok(BUILT < CARRY[1] && CARRY[0] < CARRY[1] && CARRY[1] <= SWAP);
  assert.ok(SWAP + 0.4 < STAGES[5].dur + 2);
  const layerOf = (s) => to[places.findIndex((p) => p.service === s)].layer;
  const inTurn = groups.map((_, s) => s).sort((a, b) => to.go[a] - to.go[b]).map(layerOf);
  assert.ok(inTurn.every((l, k) => !k || l >= inTurn[k - 1]));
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

test('a few services have a shape and a generic name, and one of them can die', () => {
  for (const portrait of [false, true]) {
    const list = services(cubes().length, portrait);
    const net = links(list);
    kinds(list);
    const dead = victim(list, portrait);
    assert.equal(list[dead].tier, 2);
    assert.ok(!list.some((s) => s.parent === dead), 'nothing hangs from the one that dies');
    const tags = named(list, net.hubs, dead, portrait);
    assert.equal(new Set(tags.map((t) => t.service)).size, tags.length);
    assert.equal(tags[0].service, dead);
    for (const { text } of tags) assert.match(text, /^(api|auth|db|queue|cache|search)$/);
    assert.ok(new Set(list.map((s) => s.kind)).size === 4);
  }
});

test('the death is seen while the system runs, and each frame closes on its own beat', () => {
  for (const strike of [EARLIEST, AUTO]) {
    assert.ok(dieAt(strike) >= strike + BURST + BEAT);
    assert.ok(dieAt(strike) + REBORN + 1 < LEAVE + 0.7);
    assert.ok(namesAt(strike) >= strike + BURST + BEAT && namesAt(strike) + 2 < LEAVE, 'time to read the names');
  }
  assert.ok(STEP >= 0.2, 'one snap at a time');
  assert.ok(PEEL < LEAVE + SPREAD + FORM, 'the lowest closes as the last columns arrive');
  assert.ok(BUILT <= 21.35, 'whole before stage 7 draws them');
});
