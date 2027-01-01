import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTIF, KEY, score, phrase, broken, beeperSamples } from '../core/music.js';
import { MIX } from '../core/mix.js';
import { createAudio, soft } from '../core/audio.js';
import { STAGES, STARTS, TOTAL } from '../core/timeline.js';
import { loudness, kWeighted, truePeak, clicks, RATE } from './sound-measure.js';

const by = (value, at, tries) => ({ value, at, by: 'visitor', ...(tries && { tries }) });
const auto = (value, at) => ({ value, at, by: 'auto' });
const DEFAULTS = [auto(1, 9.6), auto(2, 7.4), auto(1, 10.4), auto(20, 7.6), auto(443, 12.3), auto(1, 6.6), null, auto(2, 9.8), auto(6, 7.5), auto(1, 13.6)];
const WRONG = [by(12, 6), by(1, 5.6), by(1, 7.6, [6.2, 7.6]), by(30, 5), by(23, 8.6), by(1, 3), by(21345, 7, [2.6, 3.6, 5, 6, 7]), by(1, 7), by(3, 5), by(1, 11)];

test('the motif: one cell climbing, and an end that does not come home', () => {
  const notes = MOTIF.map(([n]) => n);
  for (const a of [0, 3, 6]) {
    assert.equal(notes[a + 1] - notes[a], 7, 'up a fifth');
    assert.equal(notes[a + 2] - notes[a + 1], -2, 'back a step');
  }
  assert.equal(notes.at(-1) - notes.at(-2), 7);
  assert.notEqual(notes.at(-1) % 12, notes[0] % 12);
});

test('the score is the same every time and stays inside its stage', () => {
  for (const decisions of [DEFAULTS, WRONG, STAGES.map(() => null)]) {
    decisions.forEach((d, i) => {
      const notes = score(i, d);
      assert.deepEqual(notes, score(i, d));
      for (const n of notes) assert.ok(n.at >= 0.5 && n.at < STAGES[i].dur && n.len > 0, `stage ${i + 1} at ${n.at}`);
    });
  }
});

test('the whole motif is heard only at the 200 OK', () => {
  const said = (i, d) => score(i, d).map((n) => (n.note - KEY[i]));
  const whole = MOTIF.map(([n]) => n).join();
  for (const decisions of [DEFAULTS, WRONG]) {
    decisions.forEach((d, i) => assert.equal(said(i, d).join().includes(whole), i === 9, `stage ${i + 1}`));
  }
  assert.ok(score(0, null).length === 2, '1986 starts with a fragment');
  assert.deepEqual(score(5, auto(1, 6.6)).filter((n) => n.at > 2 && n.at < 11), [], 'silence round the blows');
});

test('a refusal breaks the phrase and the retry takes it up again', () => {
  const cut = broken(phrase(0, 1, 0, 3, 1), 2.2);
  assert.deepEqual(cut.map((n) => [n.at, +n.len.toFixed(2), !!n.cut]), [[1, 1, false], [2, 0.2, true]]);
  // [stage, decision, when it is refused]
  for (const [i, d, when] of [[0, by(12, 6), 7.9], [2, auto(1, 10.4), 5.6], [3, by(30, 5), 6.65], [4, by(23, 8.6), null], [7, by(1, 7), 7.9], [8, by(3, 5), 5.85]]) {
    const notes = score(i, d);
    const index = notes.findIndex((n) => n.cut && (when === null || Math.abs(n.at + n.len - when) < 1e-6));
    assert.ok(index >= 0, `stage ${i + 1} is not broken`);
    const again = notes.slice(index + 1).find((n) => n.note === MOTIF[0][0] + KEY[i]);
    assert.ok(again, `stage ${i + 1} does not start again`);
  }
  for (const i of [3, 4]) assert.ok(!score(i, DEFAULTS[i]).some((n) => n.cut), 'nothing breaks when nothing is refused');
});

test('the beeper is one bit, and says two notes in turn', () => {
  const x = beeperSamples(67, 0.2, RATE);
  assert.ok(x.subarray(400, x.length - 900).every((v) => Math.abs(v) === 1));
  const rises = (from) => x.subarray(from, from + 960).reduce((n, v, i, a) => n + (i && v > a[i - 1] ? 1 : 0), 0);
  assert.ok(rises(960) < rises(1920), 'the low note, then the melody');
});

test('the ceiling holds and the table covers every stage', () => {
  for (const v of [0, 0.3, -0.5]) assert.equal(soft(v), v);
  for (const v of [0.9, 1, -3, 100]) assert.ok(Math.abs(soft(v)) <= 0.82);
  assert.equal(MIX.length, STAGES.length);
});

test('the meters read what they should', () => {
  // BS.1770: a full-scale 997 Hz sine in one channel reads -3.01 LUFS
  const x = Float32Array.from({ length: RATE * 4 }, (_, i) => Math.sin((2 * Math.PI * 997 * i) / RATE));
  assert.ok(Math.abs(loudness(kWeighted(x), 0, 4).integrated + 3.01) < 0.05);
  assert.ok(Math.abs(truePeak(x)) < 0.05);
  assert.equal(clicks(x).length, 0);
  const step = x.map((v, i) => v * 0.2 + (i > RATE ? 0.4 : 0));
  assert.equal(clicks(step).length, 1);
});

// A stand-in for the browser's audio that keeps count of what is still to be heard.
function fake() {
  const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const made = [];
  const node = (extra = {}) => ({ gain: param(), frequency: param(), detune: param(), Q: param(), offset: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect: (to) => to, disconnect() {}, addEventListener() {}, ...extra });
  const source = () => { const s = node({ stops: [], start() {}, stop(at) { this.stops.push(at); } }); made.push(s); return s; };
  const ctx = {
    currentTime: 0, sampleRate: 8000, destination: node(),
    createGain: () => node(), createBiquadFilter: () => node(), createDynamicsCompressor: () => node(), createWaveShaper: () => node(),
    createBuffer: (_, n) => ({ data: new Float32Array(n), getChannelData() { return this.data; } }),
    createOscillator: source, createBufferSource: source, createConstantSource: source,
    resume: async () => {}, suspend: async () => { ctx.suspended = true; },
  };
  return { ctx, made };
}
const at = (audio, stage, u, decision = null) => audio.update({ t: STARTS[stage] + u, from: stage, to: stage, mix: 0, stage, u, ownTape: true, decision });
const oneShot = (graph) => { const o = graph.ctx.createOscillator(); o.start(); o.stop(30); return o; };

test('nothing before it is turned on; a jump, a mute and a hidden tab stop what was to come', async () => {
  const { ctx, made } = fake();
  const listeners = {};
  globalThis.window = { AudioContext: function () { return ctx; } };
  globalThis.document = { hidden: false, addEventListener: (name, run) => { listeners[name] = run; } };
  const audio = createAudio();
  assert.equal(audio.graph(0), null);
  at(audio, 0, 1);
  assert.equal(made.length, 0);

  audio.toggle();
  const play = (stage, u) => { at(audio, stage, u); return audio.graph(stage); };
  let graph = play(6, 1);
  assert.equal(play(6, 1.03).ctx, graph.ctx, 'the same channel while time runs');
  let o = oneShot(graph);
  assert.equal(play(6, 9), null, 'nothing is handed out on the frame of a jump');
  assert.equal(o.stops.length, 2, 'stopped by the jump');
  const next = play(6, 9.03);
  assert.notEqual(next.ctx, graph.ctx, 'a new context, so the scene builds its voices again');

  o = oneShot(next);
  play(7, 0.1);
  assert.equal(o.stops.length, 2, 'seeking on to another stage stops it too');

  graph = play(7, 0.13);
  o = oneShot(graph);
  audio.toggle();
  assert.equal(o.stops.length, 2, 'stopped by mute');
  assert.equal(audio.graph(7), null);
  assert.equal(audio.nodes.live, 0);

  audio.toggle();
  o = oneShot(play(7, 0.2));
  document.hidden = true;
  listeners.visibilitychange();
  assert.equal(o.stops.length, 2, 'stopped by hiding the tab');
  assert.equal(audio.nodes.channels, 0);
  await new Promise((done) => setTimeout(done, 300));
  assert.ok(ctx.suspended);
  delete globalThis.window;
  delete globalThis.document;
});

test('a stage left behind rings out and is then released; after the end, everything is', () => {
  const { ctx } = fake();
  globalThis.window = { AudioContext: function () { return ctx; } };
  const audio = createAudio();
  audio.toggle();
  const walk = (from, to) => { for (let t = from; t <= to + 1e-9; t += 0.25) { const stage = STARTS.findLastIndex((s) => t >= s); ctx.currentTime += 0.25; at(audio, stage, t - STARTS[stage]); audio.graph(stage); } };
  walk(STARTS[7] - 1, STARTS[7] - 0.25);
  const o = oneShot(audio.graph(6));
  walk(STARTS[7], STARTS[7] + 2);
  assert.equal(o.stops.length, 1, 'still ringing');
  walk(STARTS[7] + 2.25, STARTS[7] + 5);
  assert.equal(o.stops.length, 2);

  walk(STARTS[7] + 5.25, TOTAL);
  for (let i = 0; i < 40; i++) { ctx.currentTime += 0.25; at(audio, 9, STAGES[9].dur); }
  assert.deepEqual(audio.nodes, { live: 0, channels: 0 });
  assert.equal(audio.graph(9), null);
  delete globalThis.window;
});

test('the notes of 2021 to 2025 fall where their scenes put the events', async () => {
  const ship = await import('../scenes/07-openshift.plan.js');
  const { story: city } = await import('../scenes/08-city.layout.js');
  const { story: fleet } = await import('../scenes/09-fleet.layout.js');
  const { score } = await import('../core/music.js');
  const has = (stage, d, at) => assert.ok(score(stage, d).some((n) => Math.abs(n.at - at) < 1e-9), `stage ${stage + 1}: no note at ${at.toFixed(2)}`);
  for (const d of [null, { value: 21, at: 5.7, tries: [3.5, 5.7] }, { value: 12345, at: 7, tries: [3, 4, 5, 6, 7] }]) {
    has(6, d, ship.runsAt(ship.schedule(ship.picksOf(d))) + 0.9);
  }
  for (const value of [1, 2, 3]) has(7, { value, at: 7 }, city({ value, at: 7 }).land + 2.7);
  for (const value of [3, 6]) has(8, { value, at: 5 }, fleet({ value, at: 5 }).land + 0.35);
});

test('held back by the browser nothing is put on its clock; let go, it comes in gently', () => {
  const { ctx, made } = fake();
  ctx.state = 'suspended';
  let ramp = null;
  const gain = ctx.createGain;
  ctx.createGain = () => { const g = gain(); g.gain.linearRampToValueAtTime = (v, at) => { ramp = { v, at }; }; return g; };
  ctx.resume = async () => {};
  globalThis.window = { AudioContext: function () { return ctx; } };
  const audio = createAudio();
  let changes = 0;
  audio.onchange = () => changes++;
  audio.start();
  at(audio, 0, 8);
  audio.act();
  audio.hit();
  assert.equal(audio.graph(0), null);
  assert.deepEqual([made.length, audio.running, ramp], [0, false, null]);

  ctx.currentTime = 2;
  ctx.state = 'running';
  ctx.onstatechange();
  assert.deepEqual([audio.running, changes], [true, 1]);
  assert.ok(ramp.v === 1 && ramp.at >= 3, 'over a second or so');
  ramp = null;
  ctx.onstatechange();
  assert.equal(ramp, null, 'told again that it runs, it does not start over');
  at(audio, 0, 8.02);
  assert.ok(audio.graph(0));
  delete globalThis.window;
});
