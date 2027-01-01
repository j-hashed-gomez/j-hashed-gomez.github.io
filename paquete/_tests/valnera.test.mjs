// Stage 3: the SMTP bytes, the one decision and its branches, and the pure choreography.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { packetAt, checksum } from '../core/packet.js';
import { STRINGS } from '../core/i18n.js';
import { readParams } from '../core/params.js';
import { T451, ACT_FROM, WINDOW, AUTO, CARD, outcome, again, junkHits, ride, shutter, diverted, delay, departure } from '../scenes/03-valnera.plan.js';
import { session, lines } from '../scenes/03-valnera.smtp.js';
import { envelopes, poseAt, racks, homes, riverForm, COUNT, HOMED } from '../scenes/03-valnera.river.js';
import { printed, folded } from '../scenes/03-valnera.slip.js';
import { events, createSound } from '../scenes/03-valnera.sound.js';
import { CARD_FROM } from '../core/ui.js';

const hand = (at) => ({ value: 1, at, by: 'visitor' });
const twice = { value: 1, at: 7.0, by: 'visitor', tries: [6.0, 7.0] };
const BRANCHES = { alone: null, auto: { value: 1, at: AUTO, by: 'auto' }, inTime: hand(8.6), tooSoon: hand(6.2), twice };
const codes = (d) => lines(d).filter((l) => l.who === 'S').map((l) => l.text.slice(0, 3));

test('one refusal then acceptance; a retry that is too early is refused again', () => {
  for (const d of [BRANCHES.alone, BRANCHES.auto, BRANCHES.inTime]) {
    assert.equal(codes(d).filter((c) => c === '451').length, 1);
    assert.ok(lines(d).some((l) => l.text.startsWith('250 2.0.0 Ok: queued')));
  }
  assert.equal(codes(BRANCHES.tooSoon).filter((c) => c === '451').length, 2);
  assert.equal(codes(twice).filter((c) => c === '451').length, 3);
  assert.ok(lines(BRANCHES.tooSoon).some((l) => l.text.startsWith('250 2.0.0 Ok: queued')));
  assert.deepEqual(outcome(hand(WINDOW)), { early: [], retry: WINDOW });
  assert.equal(outcome(hand(WINDOW - 0.1)).retry, AUTO);
  // a press before the refusal has been seen is no attempt, and every later one counts
  assert.deepEqual(outcome(hand(ACT_FROM - 0.5)), { early: [], retry: AUTO });
  assert.equal(outcome({ ...hand(8), tries: [6.2, 8] }).retry, 8);
  assert.ok(again(hand(6.2), 7.2) && !again(hand(6.2), 6.5) && !again(hand(8), 9) && !again(hand(6.2), AUTO));
  // with the clock full, a press right after an early one counts
  assert.ok(again(hand(7.1), 7.5) && !again(hand(6.3), 6.9));
  assert.ok(junkHits(outcome(null)).length > 5 && junkHits(outcome(hand(8))).every((h) => h < 8));
  assert.equal(outcome(null).retry, AUTO);
  // the refusal is said at its instant, whatever the branch
  for (const d of Object.values(BRANCHES)) assert.ok(Math.abs(lines(d).find((l) => l.text.startsWith('451')).u - T451) < 1e-9);
});

test('the URL reaches every branch', () => {
  assert.deepEqual(readParams('?d=retry3:1@9').decisions, { retry3: { value: 1, at: 9 } });
  assert.deepEqual(readParams('?d=retry3:1@6.2').decisions, { retry3: { value: 1, at: 6.2 } });
  assert.deepEqual(readParams('?d=retry3:1@6,retry3:1@7.5').decisions, { retry3: { value: 1, at: 7.5, tries: [6, 7.5] } });
  assert.ok(STRINGS.es.retryHint && STRINGS.en.retryHintTouch);
});

test('the frame the cube carries is the RCPT TO of the session, byte for byte', () => {
  const rcpt = session(null).find((f) => f.line?.startsWith('RCPT'));
  assert.deepEqual(rcpt.bytes, packetAt(2).bytes);
});

test('the dialogue only names example domains and documentation addresses', () => {
  for (const d of Object.values(BRANCHES)) {
    const text = lines(d).map((l) => l.text).join('\n');
    for (const [, domain] of text.matchAll(/@([\w.-]+)/g)) assert.match(domain, /(^|\.)example\.(com|net|org)$/);
    for (const f of session(d)) {
      for (const ip of [f.bytes.slice(26, 30), f.bytes.slice(30, 34)]) assert.match(ip.join('.'), /^(192\.0\.2|198\.51\.100)\./);
    }
  }
});

test('tshark follows each connection without complaint, in every branch', (t) => {
  if (spawnSync('tshark', ['-v']).status !== 0) return t.skip('tshark is not installed');
  const le32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
  for (const d of Object.values(BRANCHES)) {
    const frames = session(d).slice().sort((a, b) => a.u - b.u);
    const records = frames.map((f) => Buffer.concat([le32(Math.floor(f.u)), le32(Math.round((f.u % 1) * 1e6)), le32(f.bytes.length), le32(f.bytes.length), Buffer.from(f.bytes)]));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'valnera-'));
    const file = path.join(dir, 'smtp.pcap');
    fs.writeFileSync(file, Buffer.concat([Buffer.from('d4c3b2a1020004000000000000000000ffff000001000000', 'hex'), ...records]));
    const out = execFileSync('tshark', ['-r', file, '-o', 'ip.check_checksum:TRUE', '-o', 'tcp.check_checksum:TRUE', '-T', 'fields',
      '-e', 'ip.checksum.status', '-e', 'tcp.checksum.status', '-e', '_ws.malformed', '-e', 'tcp.analysis.flags', '-e', 'smtp.response.code'], { encoding: 'utf8' });
    fs.rmSync(dir, { recursive: true });
    const rows = out.replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    assert.equal(rows.length, frames.length);
    for (const [ip, tcp, malformed, analysis] of rows) assert.deepEqual([ip, tcp, malformed || '', analysis || ''], ['1', '1', '', '']);
    assert.ok(rows.some((r) => r[4] === '451') && rows.some((r) => r[4] === '354'));
  }
});

test('checksums hold in both directions', () => {
  for (const f of session(hand(6.2))) assert.equal(checksum(f.bytes.slice(14, 34)), 0);
});

test('the slip prints the bytes as they are said', () => {
  assert.equal(printed(2, null, 'es', 10).length, 0);
  assert.equal(printed(T451, null, 'es', 10).at(-1).kind, 'no');
  assert.ok(printed(12, hand(6.2), 'en', 40).some((r) => r.kind === 'gap' && r.text.includes('too soon')));
  assert.equal(printed(12, null, 'es', 6).length, 6);
  assert.deepEqual(folded(14, null, 'es').map((r) => r.text), ['GET /jose HTTP/1.1', '250 2.0.0 Ok: queued as 7A1E0086']);
  // the slip shows the bytes as they are: the whole 451 and the message with its request
  const all = printed(16, null, 'en', 40).map((r) => r.text);
  assert.ok(all.includes('451 4.7.1 Greylisting in action, please come back later'));
  assert.ok(all.includes('GET /jose HTTP/1.1') && all.includes('Subject: GET /jose'));
});

test('after the crossing every branch is the same, so the hand-over does not depend on the choice', () => {
  for (const d of Object.values(BRANCHES)) {
    const plan = outcome(d);
    for (const u of [13.4, 15, 17, 18.6]) {
      assert.deepEqual(ride(u, plan), ride(u, outcome(null)));
      assert.equal(shutter(u, plan), 0);
      assert.equal(diverted(u, plan), 0);
    }
  }
  assert.ok(ride(16, outcome(null)).every((v) => v === 0));
  assert.equal(departure(18.4), 1);
});

test('the packet moves without jumps, and the shutter is down from the refusal to the retry', () => {
  for (const d of Object.values(BRANCHES)) {
    for (const calm of [false, true]) {
      let before = ride(-3.6, outcome(d), calm);
      for (let u = -3.55; u <= 18.6; u += 0.05) {
        const now = ride(u, outcome(d), calm);
        assert.ok(Math.hypot(...now.map((v, n) => v - before[n])) < 1.3, `jump at ${u.toFixed(2)}`);
        before = now;
      }
    }
    assert.equal(shutter(T451 + 0.5, outcome(d), true), 1);
    assert.equal(delay(outcome(d).retry) > 0.99, true);
  }
});

test('there is a real letter for every box of the next world, and no junk goes on', () => {
  const set = envelopes(COUNT);
  const slots = racks();
  assert.equal(slots.length, HOMED);
  const home = homes(set, slots, 49.2);
  assert.equal(home.filter(Boolean).length, HOMED);
  home.forEach((s, i) => { if (s) assert.notEqual(set.look[i * 4 + 1], 2); });
  // even at the lowest quality level, which draws only the first 3400
  assert.equal(home.slice(0, 3400).filter(Boolean).length, HOMED);
});

test('the river and its arrival form are deterministic', () => {
  const a = envelopes(COUNT), b = envelopes(COUNT);
  assert.deepEqual(a.river, b.river);
  assert.deepEqual(poseAt(a, 7, 37.6), poseAt(b, 7, 37.6));
  assert.deepEqual(riverForm([0, 0, 0], a, 37.6).pos, riverForm([0, 0, 0], b, 37.6).pos);
});

test('the sound: silent while off, then rustle, shutter, stamp, chord and filing', () => {
  const kinds = new Set(events(null).map((e) => e.kind));
  for (const k of ['rush', 'paper', 'shutter', 'stamp', 'junk', 'chord', 'relay']) assert.ok(kinds.has(k), k);
  assert.equal(events(hand(6.2)).filter((e) => e.kind === 'stamp').length, 2);
  const sound = createSound();
  sound.play(null, 1, null);
  sound.play(null, 1.1, null);
});

test('the card comes at the end of the scene, after the letter is in', () => {
  assert.equal(CARD_FROM[2], CARD);
  assert.ok(CARD > AUTO + 0.6);
});
