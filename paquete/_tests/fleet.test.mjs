// Stage 9, the fifteen copies: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUE_FROM, AUTO, DEPART, SPLIT, EVEN, COPIES, plan, story, assign, pose, clients, heroAt, socket, inLine, hush,
} from '../scenes/09-fleet.layout.js';
import { capture, packetNow, readout, face, frame, sportOf, seqOf, DEST } from '../scenes/09-fleet.wire.js';
import { events } from '../scenes/09-fleet.sound.js';
import { createBraid, worldForm, TAKE, ARRIVED } from '../scenes/09-fleet.braid.js';
import { packetAt, checksum, REQUEST } from '../core/packet.js';
import { readParams } from '../core/params.js';
import { STAGES, OUT, IN } from '../core/timeline.js';
import { MATTER } from '../core/form.js';

const choice = (value, at) => ({ value, at, by: 'visitor' });
const branches = [null, choice(EVEN, CUE_FROM), choice(EVEN, AUTO - 0.01), ...[1, 2, 3, 4, 5].flatMap((v) => [choice(v, CUE_FROM), choice(v, AUTO - 0.01)])];
const both = [plan(false), plan(true)];

test('left alone they are shared evenly, and every choice serves all of them before they leave', () => {
  const auto = story(null);
  assert.deepEqual([auto.at, auto.value, auto.by, auto.poor], [AUTO, EVEN, 'auto', false]);
  for (const d of branches) {
    const s = story(d);
    assert.ok(s.land > s.at && s.land <= DEPART - 0.4 + 1e-9, `all served in time: ${s.land}`);
    const sockets = new Set(assign(s).map((a) => `${a.client}.${a.level}`));
    assert.equal(sockets.size, COPIES, 'one copy to each hollow, three to each destination');
  }
  assert.ok(DEPART < STAGES[8].dur);
});

test('all to one leaves twelve waiting in line and the other four idle', () => {
  const s = story(choice(2, CUE_FROM));
  assert.equal(assign(s).filter((a) => a.queue !== null).length, 12);
  const during = clients(s.again - 0.1, s, plan(false));
  assert.equal(during[1].strain, 1);
  assert.deepEqual(during.map((c) => c.filled.reduce((a, v) => a + v, 0)), [0, 3, 0, 0, 0]);
  assert.ok([0, 2, 3, 4].every((c) => during[c].idle > 0.99 && during[c].served === 0));
  for (const p of both) {
    const line = Array.from({ length: 12 }, (_, q) => inLine(p, 1, q));
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
      assert.ok(Math.hypot(...line[i].map((v, n) => v - line[j][n])) > p.copy, 'no two in the same place');
    }
  }
});

test('all are served on the same instant, whatever was chosen', () => {
  for (const d of branches) {
    const s = story(d);
    for (const p of both) {
      assert.ok(clients(s.hit - 0.05, s, p).every((c) => c.served === 0));
      assert.ok(clients(s.hit + 0.15, s, p).every((c) => c.served > 0.99 && c.filled.every((f) => f === 1) && c.strain === 0));
      assign(s).forEach((a, i) => {
        const at = pose(i, s.land, s, p, true).p;
        assert.ok(Math.hypot(...at.map((v, n) => v - socket(p, a.client, a.level)[n])) < 1e-6);
      });
    }
  }
});

test('no copy ever jumps, and each comes out of the one cube and goes back into it', () => {
  for (const d of branches) {
    const s = story(d);
    for (const p of both) {
      for (let i = 0; i < COPIES; i++) {
        let last = null;
        for (let u = SPLIT; u < 15; u += 1 / 60) {
          const c = pose(i, u, s, p);
          if (c.size === 0) { last = null; continue; }
          if (last) assert.ok(Math.hypot(...c.p.map((v, n) => v - last[n])) < 0.75, `copy ${i} at ${u.toFixed(2)}`);
          else if (u < 5) assert.ok(c.p[1] < p.hero[1] - 1.5 && Math.abs(c.p[2] - p.hero[2]) < 1, 'born just under the cube');
          last = c.p;
        }
        assert.equal(pose(i, 14.5, s, p).size, 0);
        assert.equal(pose(i, 1, s, p).size, 0);
      }
      const home = [0, 0, 0];
      for (const u of [0, 1.3, 14.9, 16]) assert.ok(Math.hypot(...heroAt(u, s, p, home, true)) < 1e-6, `home at ${u}`);
    }
  }
});

test('every copy is its own connection with good checksums and only documentation addresses', () => {
  assert.equal(new Set(Array.from({ length: COPIES }, (_, i) => sportOf(i))).size, COPIES);
  assert.equal(new Set(Array.from({ length: COPIES }, (_, i) => seqOf(i))).size, COPIES);
  for (const d of branches) {
    for (const f of capture(d)) {
      assert.equal(checksum(f.ip), 0);
      const length = f.tcp.length + f.payload.length;
      assert.equal(checksum([...f.ip.slice(12, 20), 0, 6, length >> 8, length & 0xff, ...f.tcp, ...f.payload]), 0);
      // the destination's SYN-ACK travels the other way
      const back = f.event === 'synack';
      assert.equal((f.tcp[back ? 2 : 0] << 8) | f.tcp[back ? 3 : 1], sportOf(f.copy));
      assert.equal(f.ip.slice(back ? 16 : 12, back ? 20 : 16).join('.'), '192.0.2.86');
      assert.equal(f.ip.slice(back ? 12 : 16, back ? 15 : 19).join('.'), '203.0.113');
      if (f.event === 'get') assert.equal(String.fromCharCode(...f.payload), REQUEST);
    }
    const gets = capture(d).filter((f) => f.event === 'get');
    assert.equal(gets.length, COPIES);
    assert.deepEqual([...new Set(gets.map((f) => f.ip[19]))].sort(), [21, 22, 23, 24, 25]);
    for (const event of ['synack', 'ack']) assert.equal(capture(d).filter((f) => f.event === event).length, COPIES);
  }
});

test('a full queue is a SYN unanswered, sent again after a second and handed elsewhere', () => {
  const s = story(choice(4, 5));
  const frames = capture(choice(4, 5)).filter((f) => f.copy === 0);
  assert.deepEqual(frames.map((f) => f.event), ['syn', 'retransmit', 'redispatch', 'synack', 'ack', 'get']);
  const [a, b, c, answer, ack, get] = frames;
  // the handshake adds up: each side acknowledges the other's number plus one
  const word = (f, at) => f.tcp.slice(at, at + 4).reduce((n, v) => n * 256 + v, 0);
  assert.equal(word(answer, 8), (word(c, 4) + 1) >>> 0);
  assert.equal(word(ack, 8), (word(answer, 4) + 1) >>> 0);
  assert.equal(word(ack, 4), word(get, 4));
  assert.ok(Math.abs(b.at - a.at - 1) < 1e-9);
  assert.deepEqual(a.tcp.slice(4, 8), b.tcp.slice(4, 8), 'a retransmission keeps its sequence number');
  assert.equal(a.ip[19], DEST[3][3]);
  assert.equal(c.ip[19], DEST[0][3]);
  assert.equal(c.at, s.again);
});

test('the bytes on a copy are the start of its own TCP header, and change with what happens', () => {
  const s = story(choice(1, 5));
  assert.deepEqual(face(3, 4, s), frame(3, 3, { syn: true }).tcp.slice(0, 12));
  assert.deepEqual(face(3, 5.5, s), frame(3, 0, { syn: true }).tcp.slice(0, 12));
  assert.deepEqual(face(3, s.land, s), frame(3, 3).tcp.slice(0, 12));
});

test('the choice is recorded for the capture, by URL too', () => {
  assert.deepEqual(readParams('?d=share9:3@5').decisions.share9, { value: 3, at: 5 });
  assert.equal(packetAt(8, { share: 3 }).record.share, 3);
  assert.equal(packetAt(8).record.share, null);
  const p = packetNow(12, choice(3, 5));
  assert.equal(p.record.share, 3);
  assert.equal(p.record.copies.length, COPIES);
  assert.equal(p.record.copies.filter((c) => c.waited).length, 12);
  assert.deepEqual(p.bytes, packetAt(8).bytes);
  assert.equal(packetNow(12, null).record.share, null);
  // wound back before the choice, the record still tells what the engine's packet tells
  const back = packetNow(3, null, { share: 3 });
  assert.equal(back.record.share, packetAt(8, { share: 3 }).record.share);
  assert.equal(back.record.copies.filter((c) => c.waited).length, 12);
  assert.equal(readout(8, null, 'en'), null);
  assert.match(readout(6.5, choice(3, 5), 'es').text, /cola llena/);
});

test('a queue stands at the door of the flooded tower and is held there', () => {
  const s = story(choice(1, CUE_FROM));
  assert.ok(s.again - (s.at + 1.36) >= 1.5, 'full for a second and a half at least');
  for (const p of both) {
    for (const client of [0, 4]) {
      for (let q = 0; q < 12; q++) assert.ok(Math.abs(inLine(p, client, q)[0] - p.clients[client].x) < p.width / 2 + 0.01);
    }
  }
});

test('one hit after a held breath, with the card out before the next year', () => {
  for (const d of branches) {
    const s = story(d);
    assert.ok(s.hit - s.land >= 0.25 && hush(s, s.hit - 0.08) > 0.99 && hush(s, s.hit + 0.05) === 0 && hush(s, s.land - 0.2) === 0);
    assert.ok(s.leave >= s.hit + 0.5 && s.leave <= DEPART + 0.5);
  }
});

test('every moment has its sound', () => {
  for (const d of branches) {
    const s = story(d);
    const names = new Set(events(s).map((e) => e.name));
    for (const n of ['rise', 'rank', 'stroke', 'all', 'fold', 'braid']) assert.ok(names.has(n), n);
    assert.equal(names.has('knock'), s.poor);
    assert.equal(names.has('voice'), !s.poor);
  }
});

test('the lanes received are the boxes that leave, and they end as the next world’s line', () => {
  for (const vertical of [false, true]) {
    const from = worldForm('fleet', 8);
    const to = worldForm('line', 9, { vertical });
    const braid = createBraid(from, to);
    assert.equal(new Set(braid.order.map((s) => s.i)).size, MATTER, 'each box used once');
    // the lighter draws keep the same boxes
    for (const cut of [Math.round(MATTER * 0.55), Math.round(MATTER * 0.8)]) {
      assert.ok(braid.order.slice(0, cut).every((s) => s.i < cut));
    }
    // taken over exactly where the shared matter draws them
    const first = braid.update({ u: TAKE, time: 0, head: [0, 0, 0] });
    for (let i = 0; i < MATTER; i += 7) {
      const j = braid.order[i].i;
      const z = from.pos[j * 3 + 2] - from.origin[2];
      if (z < -44 || z > 12) continue;
      for (let k = 0; k < 2; k++) assert.ok(Math.abs(first.pos[i * 3 + k] - from.pos[j * 3 + k]) < 1e-3);
    }
    const head = to.origin.map((v, k) => v - from.origin[k]);
    const last = braid.update({ u: ARRIVED, time: 30, head });
    for (let i = 0; i < MATTER; i++) {
      for (let k = 0; k < 3; k++) {
        assert.ok(Math.abs(last.pos[i * 3 + k] - to.pos[i * 3 + k]) < 1e-3, 'position');
        assert.ok(Math.abs(last.scale[i * 3 + k] - to.scale[i * 3 + k]) < 1e-4, 'size');
      }
    }
    // and never a wild value on the way
    for (let u = TAKE; u <= ARRIVED; u += 0.25) {
      assert.ok(braid.update({ u, time: u, head: [0, 0, -u] }).pos.every(Number.isFinite));
    }
  }
  assert.ok(ARRIVED >= STAGES[8].dur + IN - 0.001 && DEPART >= STAGES[8].dur - OUT - 0.2);
});
