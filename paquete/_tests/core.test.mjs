// Run from the repository root:  node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { STAGES, STARTS, TOTAL, IN, OUT, landing, locate } from '../core/timeline.js';
import { stageCoord, shotAt, pointAt, journeyPoint, ANCHORS, SHOTS } from '../core/path.js';
import { ADDR, REQUEST, ascii, ebcdic, checksum, ethernetFrame, packetAt, hexdump, tapeBlock } from '../core/packet.js';
import { readParams } from '../core/params.js';
import { pickLanguage, STRINGS, stageCard } from '../core/i18n.js';
import { createStages } from '../core/stages.js';
import { rng, monotone } from '../core/math.js';
import { MATTER, makeForm } from '../core/form.js';
import { tapeSamples } from '../core/audio.js';
import { arrange, slots } from '../core/cube.js';

const root = path.resolve(import.meta.dirname, '..', '..');

test('ten stages, about three minutes', () => {
  assert.equal(STAGES.length, 10);
  assert.equal(TOTAL, 180);
  STAGES.forEach((s, i) => {
    assert.ok(fs.existsSync(path.join(root, 'paquete', 'scenes', `${s.id}.js`)), s.id);
    assert.equal(locate(landing(i)).i, i);
    assert.equal(locate(landing(i)).mix, 0, `landing on ${s.id} is outside any transition`);
  });
});

test('transitions are continuous and never leave a gap', () => {
  for (let i = 1; i < 10; i++) {
    const before = locate(STARTS[i] - 1e-6);
    const after = locate(STARTS[i] + 1e-6);
    assert.deepEqual([before.from, before.to], [i - 1, i]);
    assert.deepEqual([after.from, after.to], [i - 1, i]);
    assert.ok(Math.abs(before.mix - after.mix) < 1e-4);
    assert.ok(locate(STARTS[i] - OUT + 1e-6).mix < 0.001);
    assert.ok(locate(STARTS[i] + IN - 1e-6).mix > 0.999);
  }
  assert.equal(locate(-5).t, 0);
  assert.equal(locate(999).t, TOTAL);
});

test('one camera path: forward only, without jumps', () => {
  let s = stageCoord(0);
  let shot = shotAt(0);
  for (let t = 0.05; t <= TOTAL; t += 0.05) {
    const next = stageCoord(t);
    assert.ok(next >= s - 1e-9, `goes back at ${t}`);
    s = next;
    const n = shotAt(t);
    const step = Math.hypot(...n.position.map((v, k) => v - shot.position[k]));
    assert.ok(step < Math.max(8, n.dist * 0.06), `camera jumps ${step.toFixed(1)} at ${t.toFixed(2)}`);
    shot = n;
  }
  assert.equal(stageCoord(TOTAL), 9);
  ANCHORS.forEach((a, i) => pointAt(i).forEach((v, k) => assert.ok(Math.abs(v - a[k]) < 1e-9)));
  for (const vertical of [false, true]) journeyPoint(9, vertical).forEach((v, k) => assert.ok(Math.abs(v - ANCHORS[9][k]) < 1e-9));
  assert.deepEqual(shotAt(42.5), shotAt(42.5));
  for (let i = 0; i < 10; i++) {
    for (const key of SHOTS[i]) assert.ok(key[0] >= 0 && key[0] <= STAGES[i].dur, `shot outside stage ${i + 1}`);
  }
});

test('monotone interpolation never overshoots', () => {
  const f = monotone([[0, 0], [1, 0], [2, 1], [3, 1]]);
  for (let x = 0; x <= 3; x += 0.01) assert.ok(f(x) >= 0 && f(x) <= 1);
});

test('EBCDIC matches CP037', () => {
  const text = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .<(+&!$*);-/,%_>?:#@\'="\r\n\t';
  const py = spawnSync('python3', ['-I', '-c', 'import sys;print(list(sys.argv[1].encode("cp037")))', text], { encoding: 'utf8' });
  if (py.status !== 0) return assert.deepEqual(ebcdic('GET /'), [0xc7, 0xc5, 0xe3, 0x40, 0x61]);
  const want = JSON.parse(py.stdout);
  // Python maps "\n" to 0x25, as mainframe text transfer does.
  assert.deepEqual(ebcdic(text), want);
});

test('checksums verify', () => {
  const f = ethernetFrame({ payload: ascii(REQUEST), vlan: 30 });
  assert.equal(checksum(f.ip), 0);
  assert.equal(checksum([...ADDR.client, ...ADDR.server, 0, 6, 0, f.tcp.length + f.payload.length, ...f.tcp, ...f.payload]), 0);
});

test('tape block: flag, data and XOR parity', () => {
  const t = tapeBlock([1, 2, 3]);
  assert.deepEqual(t.parity, [0xff ^ 1 ^ 2 ^ 3]);
  assert.ok(tapeSamples([0xff], 8000).length > 0);
});

test('the packet follows the journey and the decisions', () => {
  for (let i = 0; i < 10; i++) {
    const p = packetAt(i);
    assert.equal(p.layers.reduce((a, l) => a + l.length, 0), p.bytes.length);
    assert.ok(p.bytes.every((b) => Number.isInteger(b) && b >= 0 && b < 256));
    assert.ok(p.note.es && p.note.en);
  }
  assert.equal(packetAt(3, { vlan: 30 }).bytes[15], 30);
  assert.equal(packetAt(3).layers[0].length, 18);
  assert.equal(packetAt(6).layers[0].length, 14);
  assert.match(packetAt(4, { dport: 23 }).note.en, /port 23/);
  assert.equal(hexdump(packetAt(9)).flatMap((l) => l.bytes).length, packetAt(9).bytes.length);
});

test('tshark reads every frame without complaint', (t) => {
  if (spawnSync('tshark', ['-v']).status !== 0) return t.skip('tshark is not installed');
  const frames = [2, 3, 4, 5, 9].map((i) => packetAt(i).bytes);
  const le32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
  const header = Buffer.from('d4c3b2a1020004000000000000000000ffff000001000000', 'hex');
  const records = frames.map((f, i) => Buffer.concat([le32(i), le32(0), le32(f.length), le32(f.length), Buffer.from(f)]));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'paquete-')), 'frames.pcap');
  fs.writeFileSync(file, Buffer.concat([header, ...records]));
  const out = execFileSync('tshark', ['-r', file, '-o', 'ip.check_checksum:TRUE', '-o', 'tcp.check_checksum:TRUE', '-T', 'fields',
    '-e', 'ip.checksum.status', '-e', 'tcp.checksum.status', '-e', '_ws.malformed'], { encoding: 'utf8' });
  fs.rmSync(path.dirname(file), { recursive: true });
  const rows = out.trimEnd().split('\n').map((l) => l.split('\t'));
  assert.equal(rows.length, frames.length);
  for (const [ip, tcp, malformed] of rows) assert.deepEqual([ip, tcp, malformed || ''], ['1', '1', '']);
});

test('only documentation addresses', () => {
  assert.ok(ADDR.client.join('.').startsWith('192.0.2.'));
  assert.ok(ADDR.server.join('.').startsWith('198.51.100.'));
  assert.deepEqual(ADDR.clientMac.slice(0, 5), [0, 0, 0x5e, 0, 0x53]);
});

test('URL parameters fix time, language and decisions', () => {
  const p = readParams('?t=42.5&lang=en&d=vlan:30,open4:1@6,junk&fail=3:update&q=9');
  assert.equal(p.t, 42.5);
  assert.equal(p.lang, 'en');
  assert.deepEqual(p.decisions, { vlan: { value: 30, at: null }, open4: { value: 1, at: 6 } });
  assert.deepEqual(p.fail, { stage: 3, when: 'update' });
  assert.equal(p.quality, 2);
  assert.equal(readParams('').t, null);
});

test('language: URL, then the CV cookie, then the browser', () => {
  assert.equal(pickLanguage('en', 'selectedLanguage=es', 'es-ES'), 'en');
  assert.equal(pickLanguage(null, 'a=1; selectedLanguage=es', 'en-GB'), 'es');
  assert.equal(pickLanguage(null, ''), 'en'); // resume.js's default, whatever the browser says
  assert.equal(pickLanguage(null, 'selectedLanguage=fr'), 'en');
  assert.deepEqual(Object.keys(STRINGS.es), Object.keys(STRINGS.en));
});

test('every stage has its card in resume-data.js, in both languages', () => {
  const window = {};
  new Function('window', fs.readFileSync(path.join(root, 'resume-data.js'), 'utf8'))(window);
  for (const lang of ['es', 'en']) {
    for (const stage of STAGES) {
      const card = stageCard(window.CV_DATA, stage, lang);
      assert.ok(card?.title && card.text && card.period, `${stage.id} ${lang}`);
    }
  }
  assert.equal(stageCard(undefined, STAGES[1], 'es'), null);
});

test('a failing scene is contained and reported once', async () => {
  const warnings = [];
  const released = [];
  const stages = createStages({
    count: 3,
    warn: (m) => warnings.push(m),
    context: (i) => ({ i }),
    release: (ctx) => released.push(ctx.i),
    load: async (i) => {
      if (i === 1) throw new Error('boom');
      return () => ({ update: () => { if (i === 2) throw new Error('later'); return i; }, dispose() {} });
    },
  });
  await stages.keep(new Set([0, 1, 2]));
  assert.equal(stages.call(0, 'update'), 0);
  assert.ok(stages.failed(1));
  assert.equal(stages.call(2, 'update'), undefined);
  assert.equal(stages.call(2, 'update'), undefined);
  assert.ok(stages.failed(2));
  assert.equal(warnings.length, 2);
  await stages.keep(new Set([2]));
  assert.deepEqual(stages.held(), [2]);
  assert.deepEqual(released, [0]); // stage 1 never got as far as having a context
});

test('forms are deterministic and full', () => {
  const build = () => { const f = makeForm([0, 0, 0], 'none', 3); f.add([1, 2, 3], [1, 1, 1], [1, 0, 0]); return f.finish(); };
  const a = build();
  assert.equal(a.count, MATTER);
  assert.deepEqual(a.pos, build().pos);
  assert.equal(rng(1)(), rng(1)());
});

test('no unseeded randomness, wall clock or outside requests in the piece', () => {
  const files = ['main.js', 'paquete.css', ...fs.readdirSync(path.join(root, 'paquete', 'core')).map((f) => `core/${f}`),
    ...fs.readdirSync(path.join(root, 'paquete', 'scenes')).map((f) => `scenes/${f}`)];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, 'paquete', file), 'utf8');
    assert.doesNotMatch(text, /Math\.random|Date\.now|new Date|performance\.now/, file);
    assert.doesNotMatch(text, /https?:\/\/|fetch\(|XMLHttpRequest|sendBeacon|WebSocket/, file);
  }
  const page = fs.readFileSync(path.join(root, 'paquete.html'), 'utf8');
  assert.match(page, /<meta name="robots" content="noindex, nofollow">/);
  // the card of a pasted address needs absolute ones; a meta tag asks for nothing
  assert.doesNotMatch(page.replace(/<meta (property="og:|name="twitter:)[^>]*>/g, ''), /https?:\/\//);
});

test('the EBCDIC view holds the whole request, line ends included', () => {
  const p = packetAt(1);
  assert.equal(p.bytes.length, REQUEST.length);
  assert.deepEqual(p.bytes, ebcdic(REQUEST));
});

test('closed, about twenty bytes read clearly; opened, only the headers leave', () => {
  for (const stage of [0, 1, 2, 4]) {
    for (const style of [0, 1, 2]) {
      for (const portrait of [false, true]) {
        const a = arrange(packetAt(stage), portrait, style);
        const clear = a.clear.filter((c) => c > 0).length;
        assert.ok(clear >= 18 && clear <= 20, `${clear} clear bytes at stage ${stage}`);
        // every byte drawn once, the readable ones first, so a slot means the same in every world
        const order = slots(a);
        assert.equal(new Set(order).size, a.count);
        order.forEach((i, j) => assert.equal(a.clear[i] > 0, j < a.shown));
        const body = a.panes.find((p) => p.body);
        assert.equal(a.panes.filter((p) => p.body).length, 1);
        a.out.forEach((gone, i) => assert.equal(gone, i >= body.start && i < body.start + body.length ? 0 : 1));
        // header panes never overlap one another or the body
        const boxes = a.panes.map((p) => [p.centre[0] - p.w / 2, p.centre[0] + p.w / 2, p.centre[1] - p.h / 2, p.centre[1] + p.h / 2]);
        boxes.forEach((x, i) => boxes.slice(i + 1).forEach((y) => assert.ok(x[1] <= y[0] || y[1] <= x[0] || x[3] <= y[2] || y[3] <= x[2], `panes overlap, stage ${stage} style ${style} portrait ${portrait}`)));
      }
    }
  }
});
