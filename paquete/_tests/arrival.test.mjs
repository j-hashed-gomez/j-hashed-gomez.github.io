// Scene 10, the arrival: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { httpResponse, responseFrames, MSS } from '../scenes/10-arrival.response.js';
import { knotsOf, thread, frameAt, controls } from '../scenes/10-arrival.path.js';
import { monuments } from '../scenes/10-arrival.art.js';
import { place } from '../scenes/10-arrival.labels.js';
import { frameUp, frontAt, answerAt, CARD, ANSWER, AUTO, CUE_FROM, OPENS, BACK } from '../scenes/10-arrival.js';
import { READY, downloadCapture } from '../scenes/10-arrival.capture.js';
import { checksum, packetAt } from '../core/packet.js';
import { STAGES } from '../core/timeline.js';
import { cardAt } from '../core/ui.js';

const window = {};
new Function('window', fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'resume-data.js'), 'utf8'))(window);
const data = window.CV_DATA;

test('the response is a true one: its headers describe its body, which is the whole CV', () => {
  for (const lang of ['es', 'en']) {
    const r = httpResponse(data, lang);
    const headers = Object.fromEntries(r.headers);
    assert.equal(r.status, 'HTTP/1.1 200 OK');
    assert.equal(headers['Content-Type'], 'text/plain; charset=utf-8');
    assert.equal(headers['Content-Language'], lang);
    assert.equal(Number(headers['Content-Length']), Buffer.byteLength(r.body, 'utf8'));
    assert.deepEqual(Buffer.from(r.bytes), Buffer.from(r.head + r.body, 'utf8'));
    // every job title and company name in full
    for (const job of data.experience) {
      assert.ok(r.body.includes(job.title[lang]), job.title[lang]);
      assert.ok(r.body.includes(job.company), job.company);
    }
    // and every project the published CV shows
    for (const p of data.projects) assert.ok(r.body.includes(p.title[lang]) && r.body.includes(p.description[lang]), p.id);
  }
});

test('the response goes on the wire in order, whole, with correct checksums', () => {
  const frames = responseFrames(data, 'es');
  const sent = [];
  let seq = 2026;
  for (const f of frames) {
    const layer = (name) => { const l = f.layers.find((x) => x.name === name); return f.bytes.slice(l.start, l.start + l.length); };
    const ip = layer('IPv4'), tcp = layer('TCP'), http = layer('HTTP');
    assert.equal(checksum(ip), 0);
    const length = tcp.length + http.length;
    assert.equal(checksum([...ip.slice(12, 20), 0, 6, length >> 8, length & 0xff, ...tcp, ...http]), 0);
    assert.ok(http.length <= MSS);
    assert.equal(((tcp[4] << 24) | (tcp[5] << 16) | (tcp[6] << 8) | tcp[7]) >>> 0, seq);
    seq += http.length;
    sent.push(...http);
  }
  assert.deepEqual(sent, httpResponse(data, 'es').bytes);
});

// what the packet in hand at the end records of these choices
const did = (choices) => packetAt(9, choices).record;

test('what the visitor did shows as knots, and nothing they did not do', () => {
  const ids = (h) => knotsOf(h).map((k) => k.id);
  assert.deepEqual(ids({}), ['greylist']); // the 451 always happens
  assert.deepEqual(ids(did({ volume: 90, prio: 3, vlan: 30, dport: 23, place: { value: 21345, at: 5 }, replica: 1, share: 2 })),
    ['tape', 'wait', 'greylist', 'vlan', 'port', 'build', 'replica', 'queue']);
  assert.deepEqual(ids(did({ volume: 60, prio: 1, vlan: 10, dport: 443, place: { value: 12345, at: 5 }, replica: 2, share: 6 })), ['greylist']);
  // a wrong layer clicked when there is no longer time to try it leaves no trace
  assert.deepEqual(ids(did({ place: { value: 5, at: 9.2 } })), ['greylist']);
});

test('the road is one line, in the order of the years, that loops only where there is a knot', () => {
  for (const tall of [false, true]) {
    const plain = thread(tall, []);
    const knotted = thread(tall, knotsOf(did({ dport: 23 })));
    assert.ok(knotted.length > thread(tall, knotsOf({})).length);
    for (const line of [plain, knotted]) {
      for (let i = 1; i < line.length; i++) {
        assert.ok(line[i][3] >= line[i - 1][3]);
        assert.ok(Math.hypot(...[0, 1, 2].map((k) => line[i][k] - line[i - 1][k])) < 8, `gap at ${i}`);
      }
    }
    // it goes on beyond the last stop
    assert.ok(controls(tall).at(-1)[0] > 9);
    for (let era = 0; era < 10; era++) assert.ok(frameAt(era, tall).p.every(Number.isFinite));
  }
});

test('every era has its own matter, the same on every visit', () => {
  const bytes = packetAt(0).bytes;
  for (const tall of [false, true]) {
    const list = monuments(tall, bytes, []);
    assert.deepEqual(list, monuments(tall, bytes, []));
    for (let era = 0; era <= 10; era++) assert.ok(list.some((b) => b.era === era), `era ${era}`);
    for (const b of list) assert.ok([...b.p, ...b.s, ...b.q].every(Number.isFinite));
  }
});

test('the camera keeps every point it is given inside the room it is given', () => {
  const points = [[-100, 0, -200], [40, 20, -60], [0, -2, 0], [12, 5, 14]];
  const fov = 36, height = 800, rect = { x: 0, y: 0, w: 1200, h: 700 };
  const { position, target } = frameUp(points, { az: 0.5, el: 0.7, fov, rect, height });
  const norm = (v) => v.map((x) => x / Math.hypot(...v));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const fwd = norm(target.map((v, i) => v - position[i]));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  for (const p of points) {
    const d = p.map((v, i) => v - position[i]);
    const z = dot(d, fwd);
    assert.ok(z > 0);
    assert.ok(Math.abs((dot(d, right) / z) * focal) <= rect.w / 2 + 1e-6);
    assert.ok(Math.abs((dot(d, up) / z) * focal) <= rect.h / 2 + 1e-6);
  }
});

test('the timing leaves time to act, and the answer ends where you are', () => {
  assert.ok(CUE_FROM < AUTO && AUTO + OPENS + ANSWER < STAGES[9].dur && BACK > 0);
  for (const calm of [false, true]) {
    assert.ok(frontAt(0, calm) > 9);
    assert.ok(frontAt(CUE_FROM, calm) < 0); // the whole road is there before you can act
    for (let u = 0; u < 20; u += 0.1) assert.ok(frontAt(u + 0.1, calm) <= frontAt(u, calm) + 1e-9);
  }
  assert.equal(answerAt(-1), -5);
  assert.ok(Math.abs(answerAt(ANSWER) - 9) < 1e-9);
});

test('the capture is ready; without a page to hand it to, nothing is downloaded', () => {
  assert.equal(READY, true);
  assert.equal(downloadCapture({}), false);
});

test('every year finds a place on a crowded small screen, clear of words and controls', () => {
  const area = { x0: 4, y0: 60, x1: 386, y1: 780 };
  const blocked = [{ x: 8, y: 470, w: 374, h: 310 }, { x: 20, y: 60, w: 350, h: 44 }];
  const years = Array.from({ length: 10 }, (_, i) => ({ x: 190 + (i % 2) * 8, y: 200 + i * 6, w: 34, h: 16, required: true }));
  const places = place(years, blocked, area);
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const boxes = places.map((p, i) => ({ ...p, w: years[i].w, h: years[i].h }));
  for (const [i, a] of boxes.entries()) {
    assert.ok(a.x >= area.x0 && a.x + a.w <= area.x1 && a.y >= area.y0 && a.y + a.h <= area.y1);
    for (const o of blocked) assert.ok(!hit(a, o), `year ${i} under the words`);
    for (const b of boxes.slice(0, i)) assert.ok(!hit(a, b), `year ${i} over another`);
  }
  assert.deepEqual(places, place(years, blocked, area));
});

test('the job card is whole for at least five seconds and gone before you can act', () => {
  // the engine fades it in over 0.8 s and out over 0.6 s (core/ui.js)
  assert.ok((CARD[1] - 0.6) - (CARD[0] + 0.8) >= 5);
  assert.ok(CARD[1] < CUE_FROM);
});

test('a scene moves only its own job card', () => {
  for (let i = 0; i < STAGES.length; i++) {
    // moved or not, what is asked for is what this stage's scene said
    assert.deepEqual(cardAt(i, 5, undefined), cardAt(i, 5));
    const own = cardAt(i, 5, [4, 12]);
    assert.equal(own.i, i);
    assert.equal(own.v, 1);
  }
  // and the engine takes a card window from the scene on the current stage alone
  const main = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'main.js'), 'utf8');
  const given = main.split('\n').filter((line) => /\bat\.card\s*=/.test(line));
  assert.ok(given.length > 0);
  for (const line of given) assert.match(line, /j === i/, line.trim());
});

test('a tag stands next to its own year, takes its second shape if it must, or is left out', () => {
  const area = { x0: 0, y0: 0, x1: 300, y1: 300 };
  const years = [{ key: 'era-1', x: 150, y: 150, w: 30, h: 14, required: true }, { key: 'era-2', x: 150, y: 190, w: 30, h: 14, required: true }];
  const tag = { key: 'knot', beside: 'era-1', x: 20, y: 20, w: 80, h: 16 };
  const [own, other, at] = place([...years, tag], [], area);
  const gap = (a, ah, aw, b) => Math.hypot(Math.max(b.x - a.x - aw, 0, a.x - b.x - 30), Math.max(b.y - a.y - ah, 0, a.y - b.y - 14));
  assert.ok(gap(at, 16, 80, own) <= 4 && gap(at, 16, 80, other) > gap(at, 16, 80, own));
  // too wide for where its year is (centred on 150,150): the second shape
  const walls = [{ x: 0, y: 0, w: 300, h: 142 }, { x: 0, y: 142, w: 134, h: 158 }, { x: 134, y: 158, w: 166, h: 22 }];
  const narrow = place([...years, { ...tag, w: 200, other: { w: 60, h: 14 } }], walls, area)[2];
  assert.equal(narrow.turned, true);
  // no room next to the year at all: left out, never sent elsewhere
  assert.equal(place([...years, tag], [...walls, { x: 166, y: 142, w: 134, h: 16 }], area)[2], null);
});

test('the final map gives the greylisting no words, and the Spanish answer says España', async () => {
  const { KNOT_TEXT, knotsOf } = await import('../scenes/10-arrival.path.js');
  assert.equal(KNOT_TEXT.greylist, undefined);
  assert.ok(knotsOf({}).some((k) => k.id === 'greylist'));
  assert.match(httpResponse(data, 'es').body, /Cantabria, España/);
  assert.match(httpResponse(data, 'en').body, /Cantabria, Spain/);
});
