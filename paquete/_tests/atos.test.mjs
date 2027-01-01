import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv } from 'node:crypto';
import { packetAt, framesAt, resetFor, sealed, checksum, ADDR, REQUEST, TLS_RECORD, TLS_KEY, TLS_NONCE } from '../core/packet.js';
import { STAGES, OUT } from '../core/timeline.js';
import { ANCHORS } from '../core/path.js';
import {
  CUE_FROM, AUTO, SOLIDIFY, OVER, sealTimes, READ_TO, FOLD, outcome, inHand, cubePose, outerBeams, gateX, gateHalf, innerRod, INNER, timeline,
} from '../scenes/05-atos.plan.js';
import { fields, bytesOf } from '../scenes/05-atos.plates.js';
import { perimeter } from '../scenes/05-atos.wall.js';
import { makeForm, MATTER } from '../core/form.js';
import { cubes, BLOCK } from '../scenes/06-monolith.layout.js';

const part = (p, name) => bytesOf(p, name);

test('the port refused answers with a real TCP reset', () => {
  const sent = packetAt(4, { dport: 23 });
  const rst = resetFor(sent);
  const eth = part(rst, 'Ethernet'), ip = part(rst, 'IPv4'), tcp = part(rst, 'TCP');
  assert.deepEqual(eth.slice(0, 6), ADDR.clientMac);
  assert.deepEqual(eth.slice(6, 12), ADDR.gatewayMac);
  assert.deepEqual(eth.slice(12), part(sent, 'Ethernet').slice(12), 'it comes back on the same VLAN');
  assert.deepEqual(ip.slice(12, 16), ADDR.server);
  assert.deepEqual(ip.slice(16, 20), ADDR.client);
  assert.equal((ip[2] << 8) | ip[3], 40);
  assert.equal(checksum(ip), 0, 'IPv4 checksum');
  assert.equal((tcp[0] << 8) | tcp[1], 23);
  assert.equal((tcp[2] << 8) | tcp[3], 49152);
  assert.equal(tcp[13], 0x04, 'RST alone, as RFC 793 asks for a segment that carried ACK');
  assert.deepEqual(tcp.slice(4, 8), part(sent, 'TCP').slice(8, 12), 'its sequence number is the one acknowledged');
  assert.deepEqual(tcp.slice(14, 16), [0, 0]);
  assert.equal(checksum([...ADDR.server, ...ADDR.client, 0, 6, 0, tcp.length, ...tcp]), 0, 'TCP checksum');
});

test('23 is sent, reset and sent again to 443; 443 goes once', () => {
  const port = (p) => (part(p, 'TCP')[2] << 8) | part(p, 'TCP')[3];
  const refused = outcome({ value: 23, at: 8 });
  assert.ok(refused.refused);
  assert.equal(port(inHand(refused, 0.1)), 23);
  assert.equal(inHand(refused, refused.times.back + 0.1).layers.length, 3, 'the reset in hand');
  const again = inHand(refused, refused.times.resend + 0.1);
  assert.equal(port(again), 443);
  assert.notDeepEqual(part(again, 'IPv4').slice(4, 6), part(inHand(refused, 0.1), 'IPv4').slice(4, 6), 'a new IP id');
  assert.equal(port(inHand(outcome({ value: 443, at: 8 }), 0)), 443);
  assert.equal(port(inHand(null, -1)), 443);
});

test('the fields drawn under the bytes add up to each header', () => {
  const p = packetAt(4, {});
  for (const name of ['Ethernet', 'IPv4', 'TCP']) {
    const b = part(p, name);
    assert.equal(fields(name, b).reduce((a, [n]) => a + n, 0), b.length, name);
  }
});

test('however late the choice, it is over before the walls turn to stone', () => {
  for (const port of [23, 443]) {
    for (let at = CUE_FROM; at <= AUTO; at += 0.1) assert.ok(at + timeline(port, at).clear <= OVER + 1e-9, `${port} at ${at.toFixed(1)}`);
  }
  assert.ok(FOLD > READ_TO && CUE_FROM > FOLD && AUTO > CUE_FROM);
  assert.ok(SOLIDIFY === STAGES[4].dur - OUT, 'the stone starts with the boundary');
});

test('the cube ends where the engine has it, on every branch', () => {
  const home = [0.3, -0.2, -1];
  for (const tall of [false, true]) {
    for (const d of [null, { value: 23, at: 9.4 }, { value: 443, at: 6.9 }]) {
      const end = cubePose(STAGES[4].dur, outcome(d), tall, false, home);
      end.p.forEach((v, n) => assert.ok(Math.abs(v - home[n]) < 1e-6));
      assert.ok(Math.abs(end.scale - 1) < 1e-6);
    }
  }
});

test('the wall leaves both gates open and the matter holds it', () => {
  for (const tall of [false, true]) {
    for (const x of outerBeams(tall)) assert.ok(Math.abs(Math.abs(x) - gateX(tall)) > gateHalf(tall));
  }
  const f = makeForm([0, 0, 0], 'laser', 1);
  perimeter(f);
  assert.ok(f.count > 300 && f.count < MATTER * 0.55, `${f.count} boxes, within the lowest quality level`);
});

test('every piece of the next stage’s block belongs to a rod of the inner wall', () => {
  const rods = new Set();
  for (const { p } of cubes()) {
    const col = Math.floor((p[0] + BLOCK.w / 2) / 4), rank = Math.floor((BLOCK.front - p[2]) / 4);
    assert.ok(col >= 0 && col < INNER.cols && rank >= 0 && rank < INNER.ranks);
    rods.add(`${col}:${rank}`);
  }
  assert.equal(rods.size, INNER.cols * INNER.ranks);
  // and the rods stand ahead of this stage, on the way to that one
  assert.ok(ANCHORS[4][2] + innerRod(0, 0)[1] > ANCHORS[5][2] + BLOCK.front);
});

const id = (p) => (part(p, 'IPv4')[4] << 8) | part(p, 'IPv4')[5];
const dport = (p) => (part(p, 'TCP')[2] << 8) | part(p, 'TCP')[3];
const sums = (p) => {
  const ip = part(p, 'IPv4'), rest = p.bytes.slice(p.layers[2].start);
  assert.equal(checksum(ip), 0, 'IPv4 checksum');
  assert.equal(checksum([...ip.slice(12, 20), 0, 6, rest.length >> 8, rest.length & 255, ...rest]), 0, 'TCP checksum');
};

test('the TLS record is the real request under AES-128-GCM', () => {
  const head = Buffer.from(TLS_RECORD.slice(0, 5));
  assert.deepEqual([...head.subarray(0, 3)], [0x17, 0x03, 0x03], 'application data, as TLS 1.3 sends it');
  assert.equal(head.readUInt16BE(3), TLS_RECORD.length - 5);
  const open = createDecipheriv('aes-128-gcm', Buffer.from(TLS_KEY), Buffer.from(TLS_NONCE));
  open.setAAD(head);
  open.setAuthTag(Buffer.from(TLS_RECORD.slice(-16)));
  const inner = Buffer.concat([open.update(Buffer.from(TLS_RECORD.slice(5, -16))), open.final()]);
  assert.equal(inner.subarray(0, -1).toString('latin1'), REQUEST);
  assert.equal(inner.at(-1), 0x17, 'the content type that closes the inner plaintext');
  const shut = createCipheriv('aes-128-gcm', Buffer.from(TLS_KEY), Buffer.from(TLS_NONCE));
  shut.setAAD(head);
  assert.deepEqual([...head, ...shut.update(inner), ...shut.final(), ...shut.getAuthTag()], TLS_RECORD);
});

test('a sealed frame carries the record, with new lengths and checksums', () => {
  const clear = packetAt(4, { dport: 443 });
  const p = sealed(clear);
  assert.deepEqual(part(p, 'TLS'), TLS_RECORD);
  assert.deepEqual(part(p, 'Ethernet'), part(clear, 'Ethernet'));
  assert.equal((part(p, 'IPv4')[2] << 8) | part(p, 'IPv4')[3], 40 + TLS_RECORD.length);
  assert.equal(id(p), id(clear));
  sums(p);
});

test('in the hand it is sealed between the seal closing and the balancer', () => {
  for (const port of [443, 23]) {
    const plan = outcome({ value: port, at: 9 });
    const seal = sealTimes(plan);
    const names = (tau) => inHand(plan, tau).layers.at(-1).name;
    assert.equal(names(seal.from + 0.001), 'TLS', 'sealed before it leaves');
    assert.ok(seal.from <= (plan.refused ? plan.times.go2 : plan.times.go));
    assert.equal(names(seal.closed + 0.01), 'TLS');
    assert.equal(names(seal.open + 0.01), 'HTTP', 'behind the balancer it can be read');
  }
});

test('the port is open in the hex view until it is chosen', () => {
  const p = inHand(null, -1);
  assert.deepEqual(p.unknown.map((i) => i - p.layers[2].start), [2, 3, 16, 17]);
  assert.equal(inHand(outcome({ value: 443, at: 9 }), 0).unknown, undefined);
});

test('every frame sent is recorded with an id of its own, and the last good one goes on', () => {
  for (const vlan of [undefined, 10, 30]) {
    for (const port of [443, 23]) {
      const d = { dport: port, ...(vlan ? { vlan } : {}) };
      const three = framesAt(3, d), four = framesAt(4, d);
      // (a frame that got through stage 3 is the same datagram a hop later)
      const client = [...three.slice(0, -1), ...four.filter((p) => p.layers.length === 4)];
      assert.equal(new Set(client.map(id)).size, client.length, `${vlan} ${port}: ${client.map(id)}`);
      for (const p of four) sums(p);
      if (port === 23) {
        assert.deepEqual(four.map((p) => p.layers.at(-1).name), ['HTTP', 'TCP', 'TLS'], 'sent, reset, sent again');
        assert.equal(dport(four[0]), 23);
        assert.equal(part(four[1], 'TCP')[13], 0x04);
        assert.equal(dport(four[2]), 443);
      } else assert.deepEqual(four.map(dport), [443]);
      for (let stage = 5; stage < 10; stage++) assert.equal(id(packetAt(stage, d)), id(four.at(-1)), `stage ${stage + 1}`);
    }
  }
});
