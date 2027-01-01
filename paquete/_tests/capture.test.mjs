import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildCapture, taps, choicesOf } from '../capture/build.js';
import { complete } from '../capture/complete.js';
import { segment, parse, SYN, ACK, PSH, FIN, RST } from '../capture/frame.js';
import { ROOT_CAUSE } from '../capture/words.js';
import { capture as city } from '../scenes/08-city.wire.js';
import { capture as fleet } from '../scenes/09-fleet.wire.js';
import join from '../capture/join.js';
import { OTHER } from '../scenes/05-atos.plan.js';
import { HOPS } from '../console/commands.js';
import { packetAt, framesAt, ethernetFrame, checksum, ascii, ADDR, REQUEST } from '../core/packet.js';
import { session } from '../scenes/03-valnera.smtp.js';
import { httpResponse, responseFrames } from '../scenes/10-arrival.response.js';
import { READY, downloadCapture } from '../scenes/10-arrival.capture.js';

const root = path.resolve(import.meta.dirname, '..');
const window = {};
new Function('window', fs.readFileSync(path.join(root, '..', 'resume-data.js'), 'utf8'))(window);
const data = window.CV_DATA;

const did = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value, at: 8 }]));
const NOTHING = {};
const FAILED = { ...did({ volume1: 95, prio2: 3, vlan4: 30, dport5: 23, strike6: 1, place7: 54321, replica8: 1, share9: 1 }),
  retry3: { value: 1, at: 6.9, tries: [6.1, 6.9] } };

// the packets of a pcapng file, read back from its blocks
function read(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const packets = [];
  let interfaces = 0;
  for (let at = 0; at < file.length; at += view.getUint32(at + 4, true)) {
    const type = view.getUint32(at, true), length = view.getUint32(at + 4, true);
    assert.equal(length % 4, 0);
    assert.equal(view.getUint32(at + length - 4, true), length, 'block length repeated at its end');
    if (type === 1) interfaces++;
    if (type === 6) {
      const n = view.getUint32(at + 20, true);
      packets.push({ iface: view.getUint32(at + 8, true), ts: view.getUint32(at + 12, true) * 2 ** 32 + view.getUint32(at + 16, true),
        bytes: Array.from(file.subarray(at + 28, at + 28 + n)) });
    }
  }
  return { packets, interfaces };
}
const frames = (history, lang = 'en', sources) => read(buildCapture({ lang, data, history }, sources)).packets;
const starts = (bytes, prefix) => prefix.every((b, i) => bytes[i] === b);
const holds = (list, frame) => list.some((p) => starts(p.bytes, frame) && p.bytes.length - frame.length < 60);

test('without options the added frames are built exactly as the scenes build theirs', () => {
  const payload = ascii('x');
  const f = ethernetFrame({ payload, vlan: 20, ttl: 61, id: 7, seq: 5, ack: 9, flags: PSH | ACK });
  const mine = segment({ srcMac: ADDR.clientMac, dstMac: ADDR.gatewayMac, vlan: 20, src: ADDR.client, dst: ADDR.server, ttl: 61, id: 7,
    sport: 49152, dport: 80, seq: 5, ack: 9, flags: PSH | ACK, payload });
  assert.deepEqual(mine, [...f.eth, ...f.ip, ...f.tcp, ...f.payload]);
});

test('the same decisions give the same file, byte for byte, in each language', () => {
  for (const history of [NOTHING, FAILED]) {
    const es = buildCapture({ lang: 'es', data, history });
    assert.deepEqual(es, buildCapture({ lang: 'es', data, history: structuredClone(history) }));
    assert.notDeepEqual(es, buildCapture({ lang: 'en', data, history }));
  }
});

test('every frame shown on screen is in the file, untouched', () => {
  for (const history of [NOTHING, FAILED]) {
    const list = frames(history);
    const choices = choicesOf(history);
    const shown = [
      packetAt(9, choices).bytes,
      ...framesAt(3, choices).map((p) => p.bytes),
      ...framesAt(4, choices).map((p) => p.bytes),
      // what is read on screen: the client's lines of 2008, not the server's TTL or a SYN
      ...session(history.retry3 ? { ...history.retry3, by: 'visitor' } : null).filter((f) => f.who === 'C' && f.line !== null).map((f) => f.bytes),
      ...responseFrames(data, 'en').map((p) => p.bytes),
      ...city(history.replica8 ? { ...history.replica8, by: 'visitor' } : null).filter((f) => f.event !== 'answer').map((f) => f.bytes),
      ...fleet(history.share9 ? { ...history.share9, by: 'visitor' } : null).filter((f) => !['syn', 'synack', 'retransmit', 'redispatch'].includes(f.event)).map((f) => f.bytes),
    ];
    for (const frame of shown) assert.ok(holds(list, frame), `missing ${frame.slice(30, 60)}`);
  }
});

test('the checksums are right, the addresses are documentation ones, time only goes on', () => {
  for (const history of [NOTHING, FAILED]) {
    let last = 0;
    for (const { bytes, ts } of frames(history)) {
      assert.ok(ts >= last);
      last = ts;
      const f = parse(bytes);
      const at = f.vlan === null ? 14 : 18;
      const ip = bytes.slice(at, at + 20);
      const total = (ip[2] << 8) | ip[3];
      assert.equal(checksum(ip), 0);
      const tcp = bytes.slice(at + 20, at + total);
      assert.equal(checksum([...f.src, ...f.dst, 0, 6, tcp.length >> 8, tcp.length & 0xff, ...tcp]), 0);
      for (const a of [f.src, f.dst]) assert.match(a.slice(0, 3).join('.'), /^(192\.0\.2|198\.51\.100|203\.0\.113)$/);
      for (const mac of [f.srcMac, f.dstMac]) assert.deepEqual(mac.slice(0, 5), [0, 0, 0x5e, 0, 0x53]);
    }
  }
});

test('the connection behind the balancer is whole: handshake, request, answer, close', () => {
  for (const lang of ['es', 'en']) {
    const main = frames(NOTHING, lang).filter((p) => p.iface === 0).map((p) => parse(p.bytes));
    assert.deepEqual(main.slice(0, 3).map((f) => f.flags), [SYN, SYN | ACK, ACK]);
    assert.equal(main.at(-1).flags, ACK);
    assert.equal(main.filter((f) => f.flags & FIN).length, 2);
    const next = {};
    const sent = { client: [], server: [] };
    for (const f of main) {
      const who = f.src.join() === ADDR.client.join() ? 'client' : 'server';
      const other = who === 'client' ? 'server' : 'client';
      if (next[who] !== undefined) assert.equal(f.seq, next[who], `${who} sequence`);
      if (f.flags & ACK) assert.ok(f.ack <= next[other], `${who} acknowledges what was sent`);
      next[who] = f.seq + f.payload.length + (f.flags & (SYN | FIN) ? 1 : 0);
      sent[who].push(...f.payload);
    }
    assert.deepEqual(sent.client, ascii(REQUEST));
    assert.deepEqual(sent.server, httpResponse(data, lang).bytes);
  }
});

test('what the visitor did changes the file, and only that', () => {
  const words = (history) => new TextDecoder().decode(buildCapture({ lang: 'en', data, history }));
  const reset = (history) => frames(history).filter((p) => parse(p.bytes).flags & RST).length;
  assert.equal(reset(NOTHING), 0);
  assert.equal(reset(did({ dport5: 23 })), 1);
  const vlans = (history) => frames(history).map((p) => parse(p.bytes).vlan);
  assert.ok(!vlans(NOTHING).includes(30));
  assert.equal(vlans(did({ vlan4: 30 })).filter((v) => v === 30).length, 1);
  assert.ok(words(NOTHING).includes('volume set by itself, loaded first time'));
  assert.ok(words(did({ volume1: 95 })).includes('volume 95%, loaded on the second try'));
  assert.ok(words(did({ prio2: 1 })).includes('high priority'));
  assert.ok(words(FAILED).includes('Too soon: 451 again.'));
  assert.ok(words(did({ share9: 6 })).includes('you shared the copies'));
  assert.ok(words(did({ replica8: 2 })).includes('you jumped to a healthy replica'));
  const placed = { place7: { value: 12345, at: 7, tries: [3, 4, 5, 6, 7] } };
  assert.ok(words(placed).includes('in this order: 1, 2, 3, 4, 5'));
  // a click the scene did not take is not told as tried
  assert.ok(words({ place7: { value: 5, at: 1 } }).includes('placed by themselves'));
  assert.ok(words(did({ strike6: 1 })).includes('under your blow'));
});

test('the root cause is in the padding of what the server hears, and nowhere in plain sight', () => {
  for (const lang of ['es', 'en']) {
    const file = buildCapture({ lang, data, history: NOTHING });
    const padding = read(file).packets.filter((p) => p.iface === 0).flatMap((p) => {
      const total = (p.bytes[16] << 8) | p.bytes[17];
      return p.bytes.slice(14 + total);
    });
    assert.equal(String.fromCharCode(...padding.filter(Boolean)), ROOT_CAUSE[lang]);
    assert.ok(!new TextDecoder().decode(file).includes(ROOT_CAUSE[lang]));
  }
});

// The shapes stages 8 and 9 put on the wire: a SYN nobody answers, and a request without the
// rest of its connection.
test('a scene’s frames are completed without inventing an answer for a dead pod', () => {
  const pod = (n) => [203, 0, 113, n];
  const frame = (dst, sport, flags, seq, payload = []) => segment({ srcMac: ADDR.clientMac, dstMac: ADDR.gatewayMac, src: ADDR.client, dst, ttl: 59, id: 2000,
    sport, dport: 80, seq, ack: flags === SYN ? 0 : 77, flags, payload });
  const out = complete([
    { ts: 1000000, bytes: frame(pod(11), 49153, SYN, 100) },
    { ts: 2000000, bytes: frame(pod(11), 49153, SYN, 100) },
    { ts: 3000000, bytes: frame(pod(12), 49155, SYN, 200) },
    { ts: 4000000, bytes: frame(pod(12), 49155, PSH | ACK, 201, ascii(REQUEST)) },
  ], { serverTtl: 64 }).map((f) => ({ ...parse(f.bytes), ts: f.ts }));
  assert.equal(out.filter((f) => f.src.join() === pod(11).join()).length, 0);
  assert.deepEqual(out.filter((f) => f.sport === 49155 || f.dport === 49155).map((f) => f.flags), [SYN, SYN | ACK, ACK, PSH | ACK, ACK]);
  assert.ok(out.filter((f) => f.flags & SYN).every((f) => f.payload.length === 0));
});

test('the sealed request of 2016 comes after its handshake, and the capture says it is rebuilt', () => {
  for (const history of [NOTHING, FAILED]) {
    const wall = read(buildCapture({ lang: 'en', data, history })).packets.map((p) => parse(p.bytes))
      .filter((f) => f.dport === 443 || f.sport === 443);
    const syn = wall.findIndex((f) => f.flags === SYN);
    const said = wall.slice(syn + 3);
    assert.equal(said[0].payload[0], 22); // ClientHello
    assert.equal(said[0].payload[5], 1);
    assert.equal(said[1].payload[5], 2); // ServerHello
    // no hole and no overlap in either direction, up to the request
    const next = { [wall[syn].sport]: (wall[syn].seq + 1) >>> 0, 443: (wall[syn + 1].seq + 1) >>> 0 };
    for (const f of said.slice(0, 5)) {
      assert.equal(f.seq, next[f.sport]);
      next[f.sport] = (next[f.sport] + f.payload.length) >>> 0;
    }
  }
  const words = new TextDecoder().decode(buildCapture({ lang: 'en', data, history: did({ vlan4: 30 }) }));
  assert.ok(words.includes('reconstructed') && words.includes('before the port moved to VLAN 30'));
});

test('a stage jumped over has no tap, and its line says so', () => {
  const words = (seen) => new TextDecoder().decode(buildCapture({ lang: 'en', data, history: NOTHING, seen }));
  const ids = (seen) => taps({ lang: 'en', data, history: NOTHING, seen }).map((t) => t.id);
  assert.deepEqual(ids([0]), ['main']);
  assert.deepEqual(ids([0, 2, 8, 9]), ['main', 'mail', 'fleet']);
  const first = words([0]);
  for (const year of [2006, 2008, 2011, 2016, 2019, 2021, 2022, 2025]) assert.ok(first.includes(`${year} · you have not been here.`), `${year}`);
  assert.ok(first.includes('You have not reached 2026 yet'));
  assert.ok(!first.includes('the monolith broke') && !first.includes('the monolith ') && !first.includes('image layers'));
  const all = words([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(!all.includes('have not been') && !all.includes('have not reached'));
  assert.equal(all, words(undefined));
});

test('the 2016 to 2019 tap is dated after TLS 1.3 was published, and the port 23 connection is whole', () => {
  const list = read(buildCapture({ lang: 'en', data, history: did({ dport5: 23 }) })).packets;
  const wall = list.filter((p) => [23, 443].includes(parse(p.bytes).dport) || [23, 443].includes(parse(p.bytes).sport));
  for (const p of wall) assert.equal(new Date(p.ts / 1000).toISOString().slice(0, 7), '2018-10');
  const telnet = wall.map((p) => parse(p.bytes)).filter((f) => f.dport === 23 || f.sport === 23);
  assert.deepEqual(telnet.map((f) => f.flags).slice(0, 3), [SYN, SYN | ACK, ACK]);
  assert.ok(telnet.at(-1).flags & RST);
});

test('answers come in milliseconds and earlier taps close nothing', () => {
  for (const history of [NOTHING, FAILED, did({ share9: 2, replica8: 2 })]) {
    const list = read(buildCapture({ lang: 'en', data, history })).packets;
    const syns = new Map();
    for (const { iface, ts, bytes } of list) {
      const f = parse(bytes);
      if (iface && iface !== 1) assert.ok(!(f.flags & FIN), 'no close before an answer');
      if (f.flags === SYN) syns.set(`${iface} ${f.src} ${f.sport} ${f.dst}`, ts);
      if (f.flags === (SYN | ACK)) assert.ok(ts - syns.get(`${iface} ${f.dst} ${f.dport} ${f.src}`) < 10000, 'answered at once');
    }
  }
});

test('no connection is in two taps: none is read as an earlier one sent again', () => {
  for (const history of [NOTHING, FAILED, did({ volume1: 60, vlan4: 20, dport5: 443, replica8: 2, share9: 6 })]) {
    const tapOf = new Map();
    for (const { iface, bytes } of frames(history)) {
      const f = parse(bytes);
      const pair = [`${f.src}:${f.sport}`, `${f.dst}:${f.dport}`].sort().join(' ');
      if (!tapOf.has(pair)) tapOf.set(pair, iface);
      assert.equal(iface, tapOf.get(pair), pair);
    }
  }
});

test('the host refused at the perimeter is not the visitor, and is nowhere in the capture', () => {
  const other = OTHER.from.split('.').map(Number);
  for (const history of [NOTHING, FAILED, did({ dport5: 23 })]) {
    for (const { bytes } of read(buildCapture({ lang: 'en', data, history })).packets) {
      const f = parse(bytes);
      assert.ok(f.src.join() !== other.join() && f.dst.join() !== other.join());
    }
    assert.ok(!new TextDecoder().decode(buildCapture({ lang: 'en', data, history })).includes(OTHER.from));
  }
  assert.ok(!HOPS.some(([, address]) => address === OTHER.from), 'nor is its address another machine of the journey');
});

test('stages 8 and 9 give their frames once they are joined', () => {
  const one = (ip) => () => [{ at: 1, bytes: segment({ srcMac: ADDR.clientMac, dstMac: ADDR.gatewayMac, src: ADDR.client, dst: ip, ttl: 58, id: 5,
    sport: 49160, dport: 80, seq: 10, ack: 20, flags: PSH | ACK, payload: ascii(REQUEST) }) }];
  const joined = { ...join, city: one([203, 0, 113, 12]), fleet: one([203, 0, 113, 21]) };
  assert.deepEqual(taps({ lang: 'en', data, history: NOTHING }, joined).map((t) => t.id), ['main', 'mail', 'trunk', 'wall', 'city', 'fleet']);
  assert.equal(read(buildCapture({ lang: 'en', data, history: NOTHING }, joined)).interfaces, 6);
});

test('the button is ready, and without a page there is nothing to download', () => {
  assert.equal(READY, true);
  assert.equal(downloadCapture({ lang: 'en', data, history: {} }), false);
});

test('the capture has no clock, no randomness, nothing of the browser and no outside requests', () => {
  for (const folder of ['capture', 'console']) {
    for (const file of fs.readdirSync(path.join(root, folder))) {
      const text = fs.readFileSync(path.join(root, folder, file), 'utf8');
      assert.doesNotMatch(text, /Math\.random|Date\.now|new Date|performance\.now/, file);
      assert.doesNotMatch(text, /https?:\/\/|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|\beval\(|new Function/, file);
      assert.doesNotMatch(text, /navigator\.|screen\.(width|height)|getTimezoneOffset|Intl\./, file);
    }
  }
});
