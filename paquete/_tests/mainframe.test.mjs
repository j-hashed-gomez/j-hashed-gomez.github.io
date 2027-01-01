// Scene 2's numbers: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO, CHOICE_FROM, OWN, ASCII, EBCDIC, LINES, BYTE_TIMES, LAST_BYTE, jobsAhead, startOf, schedule, queueAt, clockAt,
  tapeAt, translated, parity, spin, loopAt, windowsOf, drives, banks, SLOW, RELEASE, RUNNING, WAITING, station, loading, DRIVE, startsAt, DEADLINE,
} from '../scenes/02-mainframe.plan.js';
import { createSound } from '../scenes/02-mainframe.sound.js';
import { screenState, SCREEN, layoutOf } from '../scenes/02-mainframe.console.js';
import { REQUEST, ebcdic, packetAt, DEFAULTS } from '../core/packet.js';
import { STRINGS } from '../core/i18n.js';
import { STAGES, OUT } from '../core/timeline.js';

test('the tape carries the real request, translated byte for byte', () => {
  assert.deepEqual(ASCII, Array.from(REQUEST, (c) => c.charCodeAt(0)));
  assert.deepEqual(EBCDIC, packetAt(1).bytes);
  assert.deepEqual(LINES.flat(), EBCDIC);
  assert.ok(LINES.length === 5 && LINES.every((l) => l.length <= 31));
  assert.deepEqual(ebcdic('GET '), [0xc7, 0xc5, 0xe3, 0x40]);
  for (const b of EBCDIC) assert.equal((b.toString(2).replace(/0/g, '').length + parity(b)) % 2, 1, 'odd parity');
});

test('the head takes the bytes in order, the first ones slowly enough to follow', () => {
  assert.ok(BYTE_TIMES.every((t, i) => !i || t > BYTE_TIMES[i - 1]));
  assert.ok(BYTE_TIMES[1] - BYTE_TIMES[0] > 0.19);
  BYTE_TIMES.forEach((t, n) => {
    assert.equal(translated(t), n + 1);
    assert.ok(Math.abs(tapeAt(t) - (n + 0.5)) < 0.35, `byte ${n} is under the head at its time`);
  });
  for (let u = -2, s = tapeAt(-2); u < 17; u += 0.02) { const next = tapeAt(u); assert.ok(next >= s - 1e-9, `the tape goes back at ${u}`); s = next; }
  assert.ok(LAST_BYTE < CHOICE_FROM, 'the whole request is in EBCDIC before the console asks');
  assert.ok(BYTE_TIMES[SLOW - 1] - BYTE_TIMES[0] > 1.8, 'the bytes you can see in the cube can be followed');
});

test('the priority changes who goes first and how long you wait', () => {
  assert.deepEqual([1, 2, 3].map(jobsAhead), [0, 2, 4]);
  for (const choice of [1, 2, 3]) {
    const runs = schedule(choice, 6);
    const own = runs.find((j) => j.name === OWN);
    assert.ok(Math.abs(own.from - startOf(choice, 6)) < 1e-9);
    assert.equal(runs.indexOf(own), 1 + jobsAhead(choice));
    // one initiator: never two jobs at once
    for (let u = 0; u < 17; u += 0.05) assert.equal(queueAt(u, choice, 6).filter((r) => r.state === 'run').length, 1);
  }
  assert.ok(startOf(1, 6) < startOf(2, 6) && startOf(2, 6) < startOf(3, 6));
  assert.ok(startOf(3, AUTO) < STAGES[1].dur - OUT, 'even the latest, lowest choice runs before the way out');
  assert.equal(startOf(1, 0), startOf(1, CHOICE_FROM), 'nothing starts before the console asks');
  assert.equal(queueAt(3, null, 0).find((r) => r.name === OWN).state, 'held');
  assert.equal(clockAt(8, null, 0), '02:47:18');
  // a held job is released, a moment after it gets its priority
  assert.equal(queueAt(6, 3, 6).find((r) => r.name === OWN).state, 'held');
  assert.equal(queueAt(6 + RELEASE, 3, 6).find((r) => r.name === OWN).state, 'wait');
  assert.ok(clockAt(12, 3, 6) > clockAt(12, 1, 6), 'the clock races while you wait');
});

test('the schedule keeps every dependency, whatever the priority', () => {
  const names = [RUNNING, ...WAITING].map((j) => j.name);
  for (const j of WAITING) assert.ok(names.indexOf(j.after) >= 0 && names.indexOf(j.after) < names.indexOf(j.name));
  for (const choice of [1, 2, 3]) {
    const runs = schedule(choice, 6);
    runs.forEach((j, i) => { if (j.after) assert.ok(runs.slice(0, i).some((k) => k.name === j.after), `${j.name} runs after ${j.after}`); });
  }
});

test('the schedule says when each job starts, and all of them make the deadline', () => {
  const held = startsAt(null, 0);
  assert.equal(held[OWN], undefined, 'no start is promised for a held job');
  const own = [1, 2, 3].map((choice) => {
    const starts = startsAt(choice, 6);
    for (const time of Object.values(starts)) assert.match(time, /^0\d:\d\d$/);
    for (const time of Object.values(starts)) assert.ok(time < DEADLINE, `${time} is inside the window`);
    return starts[OWN];
  });
  assert.ok(own[0] < own[1] && own[1] < own[2], 'a lower priority starts later');
});

test('the cartridge goes in as your job starts, and the drives tower over the packet', () => {
  assert.equal(loading(5, null), 0);
  assert.equal(loading(7, 9), 0);
  assert.equal(loading(10.4, 9), 1);
  for (const portrait of [false, true]) {
    const list = drives(portrait);
    assert.ok(list.filter((d) => d.s * DRIVE.h > 12).length >= 8, 'machines several times the cube');
    const s = station(list[0], portrait);
    assert.ok(Math.hypot(s.x - list[0].x, s.z - list[0].z) < 4, 'beside your drive');
  }
});

test('every queued job has its drive and only turns in its turn', () => {
  for (const portrait of [false, true]) {
    const list = drives(portrait);
    const jobs = list.filter((d) => d.job);
    assert.equal(jobs.length, 6);
    assert.equal(list[0].job, OWN);
    const own = windowsOf(list[0], 3, 6);
    assert.equal(spin(own, startOf(3, 6) - 0.01).speed, 0);
    assert.ok(spin(own, startOf(3, 6) + 2).speed > 8);
  }
  assert.ok(banks(false).length > 8);
});

test('reels have inertia and the loops settle', () => {
  const w = [[1, 3, 6]];
  assert.equal(spin(w, 0.5).angle, 0);
  assert.ok(spin(w, 1.1).speed < 2 && spin(w, 2.9).speed > 5.8, 'takes time to come up');
  assert.ok(spin(w, 3.2).speed > 1, 'and to stop');
  assert.ok(spin(w, 9).speed < 1e-4);
  assert.ok(Math.abs(spin(w, 9).angle - 12) < 1e-3);
  assert.ok(Math.abs(loopAt(w, 1.2, 0)) > 0.3);
  assert.equal(loopAt(w, 9, 0), 0);
  assert.equal(spin([[-30, Infinity, 6]], 5).speed.toFixed(3), '6.000');
});

test('the decision is on the packet record', () => {
  assert.equal(packetAt(1).job.prio, DEFAULTS.prio);
  assert.equal(packetAt(1, { prio: 3 }).job.prio, 3);
  assert.equal(packetAt(1, { prio: 9 }).job.prio, DEFAULTS.prio);
});

test('the console says the same things in both languages, with touch-sized choices', () => {
  assert.deepEqual(Object.keys(SCREEN.es), Object.keys(SCREEN.en));
  for (const key of ['priorityHint', 'priorityHintTouch']) assert.ok(STRINGS.es[key] && STRINGS.en[key]);
  const s = screenState({ u: 6, choice: null, at: 0, lang: 'en', portrait: false, focus: 2 });
  assert.ok(s.live && s.rows.length === 6 && s.rows.every((r, i) => !i || r.after));
  assert.ok(!screenState({ u: 6.1, choice: 3, at: 6, lang: 'en', portrait: false, focus: 2 }).released);
  assert.ok(screenState({ u: 7, choice: 3, at: 6, lang: 'en', portrait: false, focus: 2 }).released);
  assert.equal(screenState({ u: 6.1, choice: 3, at: 6, lang: 'en', portrait: false, focus: 2 }).ahead, 4);
  for (const portrait of [false, true]) {
    const { W, buttons } = layoutOf(portrait);
    // on a 390 px phone the screen is about 88% wide
    for (const [x, , w, h] of buttons) assert.ok(x >= 0 && x + w <= W && h * ((390 * 0.85) / W) >= (portrait ? 44 : 0));
  }
});

// A stand-in for Web Audio that rejects what the real one would reject.
function audioGraph(log) {
  const param = () => ({
    value: 0,
    setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0); },
    linearRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); log.peak = Math.max(log.peak, v); },
    exponentialRampToValueAtTime(v, t) { assert.ok(v > 0 && Number.isFinite(t), `ramp to ${v}`); },
    setTargetAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); log.target = v; },
  });
  const node = () => ({ type: '', gain: param(), frequency: param(), Q: param(), connect: (to) => to, disconnect() {}, start() { log.voices++; }, stop() { log.stopped++; } });
  const ctx = { currentTime: 0, sampleRate: 8000, createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node,
    createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }) };
  return { ctx, out: node() };
}

test('the sound: ticks with the bytes, relays for the queue, and motors that stop', () => {
  const log = { voices: 0, peak: 0, stopped: 0, target: 0 };
  const graph = audioGraph(log);
  const sound = createSound();
  for (let u = 0; u < 18.6; u += 1 / 60) sound.play(graph, u, u >= 6 ? 3 : null, 6, u > 13.4 ? (u - 13.4) / 5.2 : 0);
  assert.ok(log.voices > 200, String(log.voices));
  assert.ok(log.peak <= 0.4);
  assert.equal(log.target, 0, 'the motors are silent once the scene is left');
  // off, or a jump in time, plays nothing
  const n = log.voices;
  sound.play(null, 7, 3, 6, 0);
  sound.play(graph, 12, 3, 6, 0);
  assert.equal(log.voices, n);
  const stopped = log.stopped;
  sound.dispose();
  assert.ok(log.stopped >= stopped + 3);
});
