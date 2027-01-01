// Stage 8, the city: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { stays,
  FAIL, CUE_FROM, AUTO, READY, LEAVE, GAP, TRIO_Z, WAIT, HEAL_SPEED,
  story, trio, buildings, blocks, traffic, cubeAt, perch, squash, routes,
  CUT, DROP, IMPACT, GROUND, STUMP, dependencies, alarmAt, roofOf, size,
} from '../scenes/08-city.layout.js';
import { capture, packetNow, readout, PODS } from '../scenes/08-city.wire.js';
import { events } from '../scenes/08-city.sound.js';
import { layoutTags } from '../scenes/08-city.panel.js';
import { fleetForm, laneAt, lanesOf, packetsOf, matterSeeds } from '../scenes/08-city.js';
import { packetAt, checksum, REQUEST } from '../core/packet.js';
import { readParams } from '../core/params.js';
import { STAGES, OUT } from '../core/timeline.js';
import { ANCHORS } from '../core/path.js';
import { MATTER } from '../core/form.js';

const HOME = [0, 0, 0];
const choice = (value, at) => ({ value, at, by: 'visitor' });
const branches = [null, choice(1, CUE_FROM), choice(1, AUTO - 0.01), choice(2, 7), choice(3, CUE_FROM)];

test('left alone it heals by itself, and every choice ends connected before the city is left', () => {
  const auto = story(null);
  assert.deepEqual([auto.at, auto.target, auto.by], [AUTO, 2, 'auto']);
  for (const d of branches) {
    const s = story(d);
    assert.ok(s.target === 2 || s.target === 3, 'never left on the dead one');
    assert.ok(s.land > s.at && s.land + 130 / HEAL_SPEED < STAGES[7].dur, `the city is back: ${s.land}`);
    assert.ok(s.land + READY < LEAVE + 0.5);
  }
  assert.ok(LEAVE >= STAGES[7].dur - OUT - 0.001);
});

test('no answer, the same SYN again after 1 s and 2 s, then another address, then the request', () => {
  const frames = capture(null);
  assert.deepEqual(frames.map((f) => f.event), ['syn', 'retransmit', 'retransmit', 'connect', 'answer', 'ack', 'get']);
  const [a, b, c] = frames;
  assert.ok(Math.abs(b.at - a.at - 1) < 1e-9 && Math.abs(c.at - b.at - 2) < 1e-9);
  const seq = (f) => f.parts.tcp.slice(4, 8).join();
  assert.equal(seq(a), seq(c), 'a retransmission keeps its sequence number');
  assert.ok(frames.slice(0, 3).every((f) => f.pod === 1 && !f.back), 'and nothing comes back');
  assert.ok(frames.slice(3).every((f) => f.pod === 2));
  assert.equal(frames.at(-1).parts.payload.map((x) => String.fromCharCode(x)).join(''), REQUEST);
});

test('every frame has good checksums, its flags and only documentation addresses', () => {
  for (const d of branches) {
    let last = -1;
    for (const f of capture(d)) {
      assert.ok(f.at >= last);
      last = f.at;
      const { ip, tcp, payload } = f.parts;
      assert.equal(checksum(ip), 0);
      const length = tcp.length + payload.length;
      assert.equal(checksum([...ip.slice(12, 20), 0, 6, length >> 8, length & 0xff, ...tcp, ...payload]), 0);
      assert.equal((ip[2] << 8) | ip[3], 20 + length);
      assert.equal(tcp[13], f.flags);
      const addresses = [ip.slice(12, 16).join('.'), ip.slice(16, 20).join('.')].sort();
      assert.deepEqual(addresses, ['192.0.2.86', PODS[f.pod].join('.')].sort());
    }
  }
});

test('choosing the fallen one again shows its silence and then goes on', () => {
  const frames = capture(choice(1, 7));
  const again = frames.filter((f) => f.pod === 1 && f.at >= 7);
  assert.deepEqual(again.map((f) => f.event), ['syn', 'retransmit']);
  assert.ok(!frames.some((f) => f.pod === 1 && f.back));
  assert.equal(frames.at(-1).event, 'get');
  assert.equal(frames.at(-1).pod, 2);
});

test('the bytes in the cube follow the wire, and the choice is recorded', () => {
  const s = story(choice(3, 7));
  assert.deepEqual(packetNow(1, null).bytes, packetAt(7).bytes);
  const waiting = packetNow(FAIL + 1.5, null);
  assert.equal(waiting.bytes.length, 54);
  assert.match(waiting.note.en, /unanswered · retransmission 1/);
  assert.deepEqual(waiting.layers.map((l) => l.name), ['Ethernet', 'IPv4', 'TCP']);
  const done = packetNow(s.land, choice(3, 7));
  assert.equal(done.layers.at(-1).name, 'HTTP');
  assert.deepEqual(done.bytes.slice(30, 34), PODS[3]);
  assert.equal(done.record.replica, 3);
  assert.equal(packetNow(s.land, null).record.replica, null);
  assert.equal(packetAt(7, { replica: 3 }).record.replica, 3);
  assert.equal(readout(2, null, 'en'), null);
  assert.match(readout(FAIL + 0.5, null, 'es').text, /sin respuesta/);
});

test('the decision can be fixed by URL, and every branch reached', () => {
  for (const value of [1, 2, 3]) {
    assert.deepEqual(readParams(`?d=replica8:${value}@7`).decisions.replica8, { value, at: 7 });
  }
});

test('requests queue behind the fallen replica, never on top of one another, and then drain', () => {
  for (const portrait of [false, true]) {
    const land = story(null).land;
    const stopped = traffic(land - 0.1, land, portrait).filter((c) => c.wait > 0.99);
    assert.ok(stopped.length >= 20, String(stopped.length));
    for (let i = 0; i < stopped.length; i++) {
      for (let j = i + 1; j < stopped.length; j++) {
        assert.ok(Math.hypot(stopped[i].x - stopped[j].x, stopped[i].z - stopped[j].z) > GAP - 0.5);
      }
    }
    assert.equal(traffic(FAIL - 0.2, land, portrait).filter((c) => c.wait > 0).length, 0);
    assert.equal(traffic(land + 2.5, land, portrait).filter((c) => c.wait > 0.5).length, 0);
    assert.ok(traffic(14, land, portrait).length <= 420);
    assert.deepEqual(traffic(8.3, land, portrait), traffic(8.3, land, portrait));
    assert.equal(routes(portrait).length, 3);
  }
});

test('the packet never jumps, reaches a healthy replica and goes back to its place to leave', () => {
  for (const d of branches) {
    const s = story(d);
    for (const portrait of [false, true]) {
      let last = cubeAt(0, s, HOME, portrait);
      assert.deepEqual(last, HOME);
      for (let u = 1 / 60; u < 18; u += 1 / 60) {
        const p = cubeAt(u, s, HOME, portrait);
        assert.ok(Math.hypot(...p.map((v, i) => v - last[i])) < 0.5, `step at ${u.toFixed(2)}`);
        last = p;
      }
      assert.ok(Math.hypot(...last) < 1e-6);
      const top = perch(trio(portrait)[s.target - 1]);
      assert.ok(Math.hypot(...cubeAt(s.land, s, HOME, portrait).map((v, i) => v - top[i])) < 1e-6);
    }
  }
  assert.ok(WAIT[0] > 2, 'it waits beside the fallen one, not in front of it');
  assert.deepEqual(squash(3, 10), [1, 1]);
});

test('the city stands clear of the replicas and fits the shared matter, block for block', () => {
  const list = buildings();
  assert.ok(list.length > 450);
  for (const b of list) assert.ok(!(Math.abs(b.x) <= 9 && Math.abs(b.z - TRIO_Z) < 3.5));
  assert.ok(blocks(list).length + 36 <= MATTER, String(blocks(list).length));
  assert.deepEqual(buildings(), list);
});

test('it gathers into exactly the next world’s packets, sixteen to each of five lanes', () => {
  const form = fleetForm(ANCHORS[8]);
  const ids = packetsOf(form);
  assert.equal(ids.length, 80);
  const lanes = lanesOf(form, ids);
  for (const lane of [-2, -1, 0, 1, 2]) assert.equal(lanes.filter((l) => l === lane).length, 16);
  const seeds = matterSeeds();
  // as the matter shader: z runs round the lane, x spreads with distance
  const [x, y, z, k] = laneAt(form, seeds, ids[0], 145.4);
  assert.ok(z - ANCHORS[8][2] <= 12 && z - ANCHORS[8][2] >= -44);
  assert.ok(Math.abs(y - (ANCHORS[8][1] - 2.3)) < 1e-4);
  assert.ok(Number.isFinite(x) && k >= 0 && k <= 1);
});

test('every moment has its sound', () => {
  for (const d of branches) {
    const names = new Set(events(story(d)).map((e) => e.name));
    for (const n of ['served', 'powerdown', 'collapse', 'alarm', 'call', 'leap', 'land', 'relight', 'ready', 'leave', 'dock']) assert.ok(names.has(n), n);
    assert.equal(names.has('timeout'), story(d).dead);
  }
});

test('only what hangs from the fallen service goes dark, link by link', () => {
  const list = buildings();
  const links = dependencies(list);
  assert.ok(links.length > 30 && links.length < 80, String(links.length));
  const hop = new Map([[-1, 0]]);
  for (const l of links) {
    assert.ok(hop.has(l.from), 'a caller is reached through something already reached');
    assert.equal(l.hop, hop.get(l.from) + 1);
    assert.ok(!hop.has(l.to), 'and only once');
    hop.set(l.to, l.hop);
  }
  assert.ok(hop.size - 1 < list.length / 6, 'most of the city does not depend on it');
  assert.deepEqual(dependencies(list), links);
  assert.ok(alarmAt(4) < AUTO - 0.5, 'the alarm has run its course before the client gives up');
});

test('lights cut, a held beat, then the fall', () => {
  const [middle] = trio(false);
  assert.ok(DROP > FAIL + CUT * 12 + 0.2);
  assert.equal(roofOf(middle, DROP), middle.top);
  assert.ok(roofOf(middle, IMPACT) < GROUND + STUMP + 1);
  assert.equal(size(0), 1);
  assert.equal(size(18), 1);
  assert.ok(size(2) > 1.4 && size(13) > 1.3);
});

test('part of the city stays standing to either side of the way on', () => {
  const all = blocks(buildings());
  const standing = all.filter(stays);
  assert.ok(standing.length > all.length * 0.3 && standing.length < all.length * 0.9, `${standing.length} of ${all.length}`);
  assert.ok(standing.every((b) => b.z < 6 && (b.z < -10 || Math.abs(b.x) > 11)), 'nothing on the way out, round the replicas');
  assert.ok(standing.some((b) => b.x < 0) && standing.some((b) => b.x > 13), 'on both sides');
});

test('no two tags touch, and each stays on the screen', () => {
  const wants = [{ x: 180, y: 300, w: 120, h: 28 }, { x: 190, y: 302, w: 120, h: 28 }, { x: 200, y: 140, w: 120, h: 28 }];
  const spots = layoutTags(wants, 360, 128);
  spots.forEach((a, i) => {
    assert.ok(a.x >= 6 && a.x + a.w <= 354 && a.y >= 128);
    spots.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));
  });
});

test('left alone, nobody is recorded as having chosen', () => {
  const s = story(null);
  assert.deepEqual([packetNow(s.land, null).record.replica, packetNow(s.land, null).record.by], [null, null]);
  const auto = packetNow(s.land, { value: 2, at: AUTO, by: 'auto' }).record;
  assert.deepEqual([auto.replica, auto.by, auto.answered], [null, 'auto', 2]);
  assert.equal(packetNow(s.land, { value: 3, at: 7, by: 'visitor' }).record.replica, 3);
});

test('a tag never goes below the floor it is given, and goes beside what is in its way', () => {
  const wants = [{ x: 180, y: 240, w: 100, h: 28 }];
  const blocked = [{ x: 120, y: 84, w: 120, h: 170 }];
  const [spot] = layoutTags(wants, 568, 84, blocked, 260);
  assert.ok(spot.y + spot.h <= 260 && spot.y >= 84);
  assert.ok(spot.x + spot.w <= 120 || spot.x >= 240);
});
