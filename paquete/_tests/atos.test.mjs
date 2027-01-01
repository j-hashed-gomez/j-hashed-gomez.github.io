import test from 'node:test';
import assert from 'node:assert/strict';
import { packetAt, resetFor, checksum, ADDR } from '../core/packet.js';
import { STAGES, OUT } from '../core/timeline.js';
import { ANCHORS } from '../core/path.js';
import {
  CUE_FROM, AUTO, SOLIDIFY, READ_TO, FOLD, outcome, inHand, cubePose, outerBeams, gateX, gateHalf, innerRod, INNER, timeline,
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
    for (let at = CUE_FROM; at <= AUTO; at += 0.1) assert.ok(at + timeline(port, at).clear <= SOLIDIFY, `${port} at ${at.toFixed(1)}`);
  }
  assert.ok(FOLD > READ_TO && CUE_FROM > FOLD && AUTO > CUE_FROM);
  assert.ok(SOLIDIFY === STAGES[4].dur - OUT, 'the stone starts with the boundary');
});

test('the cube ends where the engine has it, on every branch', () => {
  const home = [0.3, -0.2, -1];
  for (const tall of [false, true]) {
    for (const d of [null, { value: 23, at: 9.4 }, { value: 443, at: 6.9 }]) {
      const end = cubePose(17, outcome(d), tall, false, home);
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
