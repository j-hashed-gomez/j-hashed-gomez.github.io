// Stage 4's numbers: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { packetAt, framesAt, checksum, TRUNK_VLANS } from '../core/packet.js';
import { STAGES, OUT } from '../core/timeline.js';
import {
  AUTO, CUE_FROM, CLAMP, TIMES, VLANS, RACKS, SWITCH, devices, flows, busy, outcome, inHand, packetPose, waveRadius,
} from '../scenes/04-ambar.plan.js';
import { createSound } from '../scenes/04-ambar.sound.js';

const ethernet = (p) => p.bytes.slice(0, p.layers[0].length);

test('the tag is four real bytes between the source MAC and the EtherType', () => {
  const bare = ethernet(packetAt(3, { vlan: null }));
  assert.equal(bare.length, 14);
  for (const vlan of VLANS) {
    const tagged = ethernet(packetAt(3, { vlan }));
    assert.deepEqual(tagged, [...bare.slice(0, 12), 0x81, 0x00, 0x00, vlan, ...bare.slice(12)]);
  }
});

test('one VLAN of the three is not carried: dropped, then sent again in one that is', () => {
  assert.deepEqual(VLANS.filter((v) => !TRUNK_VLANS.includes(v)), [30]);
  assert.equal(packetAt(3, { vlan: 30 }).bytes[15], 30, 'stage 3 is the frame as sent');
  assert.equal(packetAt(4, { vlan: 30 }).bytes[15], 20, 'only a carried VLAN gets further');
  assert.equal(packetAt(4, { vlan: 10 }).bytes[15], 10, 'your own VLAN goes on with you');
  const id = (p) => (p.bytes[p.layers[1].start + 4] << 8) | p.bytes[p.layers[1].start + 5];
  assert.equal(id(packetAt(3, { vlan: 30 })), 1986);
  assert.equal(id(packetAt(3, { vlan: 20, resent: true })), 1987);
  assert.equal(id(packetAt(4, { vlan: 30 })), 1987);
  assert.equal(id(packetAt(4, { vlan: 20 })), 1986);
});

test('the frame in hand, instant by instant, on both branches', () => {
  assert.deepEqual(inHand(null, -1), { vlan: null });
  const right = outcome({ value: 10, at: 5 });
  assert.equal(right.dropped, false);
  assert.deepEqual(inHand(right, CLAMP - 0.01), { vlan: null });
  assert.deepEqual(inHand(right, CLAMP), { vlan: 10 });
  const wrong = outcome({ value: 30, at: 5 });
  assert.equal(wrong.dropped, true);
  assert.equal(wrong.carried, 20);
  assert.deepEqual(inHand(wrong, CLAMP), { vlan: 30 });
  assert.deepEqual(inHand(wrong, TIMES.wrong.resend), { vlan: null, resent: true });
  assert.deepEqual(inHand(wrong, TIMES.wrong.clamp), { vlan: 20, resent: true });
  assert.equal(outcome({ value: 1, at: 5 }).chosen, 20, 'a plain click takes VLAN 20');
});

test('every frame of both branches passes tshark', (t) => {
  if (spawnSync('tshark', ['-v']).status !== 0) return t.skip('tshark is not installed');
  const frames = [{ vlan: null }, { vlan: 10 }, { vlan: 20 }, { vlan: 30 }, { vlan: 20, resent: true }].map((c) => packetAt(3, c).bytes);
  for (const p of [packetAt(3, { vlan: 20 })]) assert.equal(checksum(p.bytes.slice(18, 38)), 0);
  const le32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
  const header = Buffer.from('d4c3b2a1020004000000000000000000ffff000001000000', 'hex');
  const records = frames.map((f, i) => Buffer.concat([le32(i), le32(0), le32(f.length), le32(f.length), Buffer.from(f)]));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ambar-'));
  const file = path.join(dir, 'frames.pcap');
  fs.writeFileSync(file, Buffer.concat([header, ...records]));
  const out = execFileSync('tshark', ['-r', file, '-o', 'ip.check_checksum:TRUE', '-o', 'tcp.check_checksum:TRUE', '-T', 'fields',
    '-e', 'ip.checksum.status', '-e', 'tcp.checksum.status', '-e', '_ws.malformed', '-e', 'vlan.id'], { encoding: 'utf8' });
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
  const rows = out.replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
  assert.deepEqual(rows.map((r) => r[3] || ''), ['', '10', '20', '30', '20']);
  for (const [ip, tcp, malformed] of rows) assert.deepEqual([ip, tcp, malformed || ''], ['1', '1', '']);
});

test('the choice comes by itself in time, and both branches end before the aisle is taken apart', () => {
  const dur = STAGES[3].dur;
  assert.ok(CUE_FROM < AUTO);
  for (const branch of Object.values(TIMES)) assert.ok(AUTO + branch.rest < dur - OUT + 0.3, String(AUTO + branch.rest));
  assert.equal(waveRadius(AUTO, null), -1);
  assert.equal(waveRadius(AUTO, outcome({ value: 20, at: AUTO })), -1);
  assert.ok(waveRadius(AUTO + TIMES.right.wave + 1, outcome({ value: 20, at: AUTO })) > 15);
});

test('the packet goes into the port, comes out and is back on its path, without jumping', () => {
  const home = [0, 0, 0];
  for (const tall of [false, true]) {
    for (const value of [20, 30]) {
      const plan = outcome({ value, at: 6 });
      let before = packetPose(0, plan, home, tall);
      for (let u = 1 / 30; u < 14; u += 1 / 30) {
        const now = packetPose(u, plan, home, tall);
        const step = Math.hypot(...now.p.map((v, n) => v - before.p[n]));
        // a new copy appears where the old one was sent from: only while it has no size
        // (riding the fibre it covers most of a metre a frame)
        assert.ok(step < 1 || Math.min(now.scale, before.scale) < 0.02, `jump of ${step.toFixed(2)} at u=${u.toFixed(2)} (vlan ${value})`);
        assert.ok(now.scale >= 0 && now.scale <= 1);
        before = now;
      }
      assert.deepEqual(before.p.map((v) => Math.round(v * 1e6) / 1e6 + 0), home);
      assert.equal(before.scale, 1);
    }
  }
});

test('the racks hold their devices without overlaps, and the switch has its own units', () => {
  const used = new Set();
  for (const d of devices()) {
    for (let n = 0; n < d.units; n++) {
      const key = `${d.side}:${d.k}:${d.u + n}`;
      assert.ok(d.u + n < RACKS.units && !used.has(key), key);
      used.add(key);
    }
  }
  assert.equal(used.size, 2 * RACKS.count * RACKS.units - SWITCH.units);
});

test('every light has a train of frames behind it: the same numbers each time', () => {
  const list = flows();
  assert.deepEqual(flows(), list);
  for (const f of list) {
    assert.ok(VLANS.includes(f.vlan) && f.length > 0);
    const delay = f.length / 16;
    assert.equal(busy(f, f.phase + 0.01), true);
    assert.equal(busy(f, f.phase + delay + 0.01, delay), true, 'it arrives when the fibre says');
    assert.equal(busy(f, f.phase + f.burst + 0.01), false);
  }
});

test('the sound: nothing while off, and it can be stopped', () => {
  const sound = createSound();
  for (let u = 0; u < 17; u += 0.1) sound.play(null, u, outcome({ value: 30, at: 6 }), 17);
  sound.dispose();
});

test('the record keeps every frame sent: the dropped one and the good one', () => {
  const vid = (p) => p.bytes[12] === 0x81 ? p.bytes[15] : null;
  const both = framesAt(3, { vlan: 30 });
  assert.deepEqual(both.map(vid), [30, 20]);
  assert.deepEqual(framesAt(3, { vlan: 10 }).map(vid), [10]);
  assert.deepEqual(framesAt(3, {}).map(vid), [20]);
  assert.equal(framesAt(4, { vlan: 30 }).length, 1);
});
