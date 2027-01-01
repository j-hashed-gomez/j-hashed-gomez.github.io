// The cube's motif: the notes, where each era lets them be heard, and how each era plays them.
// The score is a pure function of the stage and the visitor's decision.
import { plan as tapePlan, AUTO_LEVEL } from '../scenes/01-spectrum.tape.js';
import { startOf } from '../scenes/02-mainframe.plan.js';
import { outcome as mail, T451 } from '../scenes/03-valnera.plan.js';
import { outcome as vlan } from '../scenes/04-ambar.plan.js';
import { outcome as port, IGNITE } from '../scenes/05-atos.plan.js';
import { BURST, ORDER, SETTLED } from '../scenes/06-monolith.layout.js';
import { schedule, picksOf, runsAt, FLIGHT } from '../scenes/07-openshift.plan.js';
import { story as city, FAIL } from '../scenes/08-city.layout.js';
import { story as fleet } from '../scenes/09-fleet.layout.js';

// One cell, "up a fifth, back a step", said three times, each a step higher, and then begun a
// fourth time and left open: it stops on the ninth. [note (MIDI), length in beats]
export const MOTIF = [
  [60, 1], [67, 0.5], [65, 1.5], // C G F
  [62, 1], [69, 0.5], [67, 1.5], // D A G
  [64, 1], [71, 0.5], [69, 1.5], // E B A
  [67, 1], [74, 3], //              G D ...
];

// Semitones for each stage: the scenes that are tuned round A get the motif in A.
export const KEY = [0, 0, 0, 0, 0, -3, 0, -3, -3, 0];

// Motif notes `first` to `last` (not included) from second `at`, `beat` seconds to the beat.
export function phrase(stage, at, first, last, beat, gain = 1, more = {}) {
  let when = at;
  return MOTIF.slice(first, last).map(([note, beats]) => {
    const n = { at: when, note: note + KEY[stage], len: beats * beat, gain, ...more };
    when += n.len;
    return n;
  });
}

// A refusal at second `when`: what is sounding stops there and the rest is never said.
export const broken = (notes, when) => notes.filter((n) => n.at < when - 0.05)
  .map((n) => (n.at + n.len > when ? { ...n, len: when - n.at, cut: true } : n));

// For each stage, the notes (in seconds of the scene) given the decision in force, or null.
const SCORES = [
  // 1986: two notes and no more, then the first cell once the tape is in
  (d) => {
    const title = phrase(0, 1.2, 0, 2, 0.5);
    if (!d) return title;
    const p = tapePlan(d.at, d.by === 'auto' ? AUTO_LEVEL : d.value);
    if (p.ok) return [...title, ...phrase(0, p.first.end + 0.2, 0, 3, 0.4)];
    return [...title, ...broken(phrase(0, p.at + 0.3, 0, 3, 0.75), p.fail), ...phrase(0, p.second.end + 0.2, 0, 3, 0.4)];
  },
  // 2006: the cell and one note more, and the cell again as your job starts
  (d) => [...phrase(1, 1.8, 0, 4, 0.55), ...(d ? phrase(1, startOf(d.value, d.at) + 0.9, 0, 3, 0.5) : [])],
  // 2008: 451 breaks it; the accepted retry takes it up from the top
  (d) => {
    const first = broken(phrase(2, T451 - 1.1, 0, 3, 0.5), T451);
    const opening = phrase(2, 1.4, 0, 3, 0.45, 0.6);
    if (!d) return [...opening, ...first];
    const plan = mail(d);
    const early = plan.early.flatMap((refused) => broken(phrase(2, refused - 0.35, 0, 3, 0.3), refused));
    return [...opening, ...first, ...early, ...phrase(2, plan.retry + 0.9, 0, 6, 0.4)];
  },
  // 2011: two cells run down the lit aisle; a dropped frame breaks them first
  (d) => {
    const opening = phrase(3, 1.2, 0, 3, 0.4, 0.7);
    const p = vlan(d);
    if (!p) return opening;
    const T = p.times;
    const again = p.dropped ? broken(phrase(3, p.at + 0.6, 0, 3, 0.5), p.at + T.drop) : [];
    return [...opening, ...again, ...phrase(3, p.at + T.wave + 0.4, 0, 6, 0.36)];
  },
  // 2016: through the wall it goes on; reset on port 23
  (d) => {
    // (as the beams of the wall come on; no note of the score starts before half a second)
    const opening = phrase(4, Math.max(0.5, IGNITE), 0, 3, 0.4, 0.7);
    const p = port(d);
    if (!p) return opening;
    const T = p.times;
    const again = p.refused ? broken(phrase(4, p.at + 0.2, 0, 3, 0.4), p.at + T.wall) : [];
    return [...opening, ...again, ...phrase(4, p.at + T.clear + 0.5, 0, 6, 0.3)];
  },
  // 2019: one note, then almost nothing until it bursts; it opens as the cubes find their places
  (d) => {
    const before = phrase(5, 1.2, 0, 1, 1.4, 0.45);
    if (!d) return before;
    const burst = Math.max(d.at, 2.2) + BURST;
    return [...before,
      ...phrase(5, burst + ORDER, 0, 3, 0.55),
      ...phrase(5, burst + SETTLED + 0.1, 3, 9, 0.46, 1, { under: -12 }),
    ].filter((n) => n.at < 20.5);
  },
  // 2021: a note for each layer the visitor seats, a false start for one that cannot, and the
  // motif once the image runs (the times of 2021 to 2025 are the scenes' own)
  (d) => {
    const events = schedule(picksOf(d));
    const picks = events.filter((e) => e.by === 'visitor').flatMap((e) => (e.ok
      ? phrase(6, e.at + FLIGHT, e.id - 1, e.id, 0.5)
      : broken(phrase(6, e.at + 0.2, 0, 3, 0.35), e.at + FLIGHT)));
    return [...picks, ...phrase(6, runsAt(events) + 0.9, 0, 9, 0.3)];
  },
  // 2022: the pod dies in the middle of it; the recovered city says three cells
  (d) => {
    const first = broken(phrase(7, 3.6, 0, 6, 0.45), FAIL);
    if (!d) return first;
    const s = city(d);
    const again = s.dead ? broken(phrase(7, s.at + 0.2, 0, 3, 0.35), s.at + 0.9) : [];
    return [...first, ...again, ...phrase(7, s.land + 2.7, 0, 9, 0.28)];
  },
  // 2025: many at once: the phrase in two voices, on the measure they all keep
  (d) => {
    const first = phrase(8, 2.4, 0, 3, 0.35, 0.7);
    if (!d) return first;
    const s = fleet(d);
    const again = s.poor ? broken(phrase(8, s.at + 0.2, 0, 3, 0.35), s.at + 0.85) : [];
    const lead = phrase(8, s.land + 0.35, 0, 9, 0.35);
    const follow = phrase(8, s.land + 1.4, 0, 6, 0.35, 0.55);
    return [...first, ...again, ...lead, ...follow];
  },
  // 2026: 200 OK. The whole of it, once, and it does not come home.
  (d) => {
    const arriving = phrase(9, 1.2, 0, 3, 0.55, 0.6);
    if (!d) return arriving;
    return [...arriving, ...phrase(9, d.at + 2.5, 0, MOTIF.length, 0.36, 1, { under: -12 })];
  },
];

export const score = (stage, decision) => SCORES[stage](decision).sort((a, b) => a.at - b.at);

// ---------- the instruments ----------
const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);

// One partial: attack, then a decay that ends with the note (plus its ring).
function partial({ ctx, out }, at, freq, length, peak, type = 'sine', attack = 0.012, to = out) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(peak * 0.002, at + length);
  g.gain.linearRampToValueAtTime(0, at + length + 0.02);
  o.connect(g).connect(to);
  o.start(at);
  o.stop(at + length + 0.03);
}

// A contact closing: a few milliseconds of noise with a soft edge.
function tick({ ctx, out }, at, freq, peak) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.03), ctx.sampleRate);
  const data = b.getChannelData(0);
  let seed = 4242;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    const s = i / ctx.sampleRate;
    data[i] = ((seed / 2147483647) * 2 - 1) * Math.min(1, s / 0.001) * Math.exp(-s * 190);
  }
  const src = ctx.createBufferSource();
  src.buffer = b;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 2;
  const g = ctx.createGain();
  g.gain.value = peak;
  src.connect(f).connect(g).connect(out);
  src.start(at);
}

// 1986 had one bit: a loudspeaker either in or out. Two notes at once means taking turns,
// here every fiftieth of a second, the note and the C below.
export function beeperSamples(note, seconds, rate) {
  const out = new Float32Array(Math.ceil(seconds * rate));
  const voices = [hz(note), hz(48)];
  const slot = Math.round(rate / 50);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    phase = (phase + voices[Math.floor(i / slot) % 2] / rate) % 1;
    const edge = Math.min(1, i / (rate * 0.004), (out.length - 1 - i) / (rate * 0.012));
    out[i] = (phase < 0.5 ? 1 : -1) * edge;
  }
  return out;
}

const PLAY = [
  (s, at, n) => {
    const samples = beeperSamples(n.note, n.len + (n.cut ? 0 : 0.05), s.ctx.sampleRate);
    const b = s.ctx.createBuffer(1, samples.length, s.ctx.sampleRate);
    b.getChannelData(0).set(samples);
    const src = s.ctx.createBufferSource();
    src.buffer = b;
    const soft = s.ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2600;
    const g = s.ctx.createGain();
    g.gain.value = 0.085 * n.gain;
    src.connect(soft).connect(g).connect(s.out);
    src.start(at);
  },
  // 2006: a motor's hum on the note, a relay to start it
  (s, at, n, len) => {
    tick(s, at, 1800, 0.3 * n.gain);
    const soft = s.ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1100;
    soft.connect(s.out);
    partial(s, at, hz(n.note - 12), len + 0.15, 0.09 * n.gain, 'sawtooth', 0.07, soft);
    partial(s, at, hz(n.note) * 1.003, len + 0.15, 0.1 * n.gain, 'triangle', 0.07, soft);
  },
  // 2008: warm, like the evening
  (s, at, n, len) => {
    partial(s, at, hz(n.note), len + 0.5, 0.13 * n.gain, 'triangle', 0.035);
    partial(s, at, hz(n.note) * 1.004, len + 0.4, 0.04 * n.gain, 'sine', 0.05);
  },
  // 2011: light down a fibre
  (s, at, n, len) => {
    tick(s, at, 4200, 0.12 * n.gain);
    partial(s, at, hz(n.note + 12), len + 0.25, 0.085 * n.gain, 'sine', 0.004);
    partial(s, at, hz(n.note), len + 0.3, 0.07 * n.gain, 'triangle', 0.006);
  },
  // 2016: two beams, not quite in step
  (s, at, n, len) => {
    const soft = s.ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1500;
    soft.connect(s.out);
    for (const detune of [0.996, 1.004]) partial(s, at, hz(n.note) * detune, len + 0.2, 0.06 * n.gain, 'sawtooth', 0.025, soft);
  },
  // 2019: slow and wide, with its own octave under it once things are in order
  (s, at, n, len) => {
    partial(s, at, hz(n.note), len + 0.9, 0.11 * n.gain, 'triangle', 0.09);
    partial(s, at, hz(n.note + 12), len + 0.6, 0.025 * n.gain, 'sine', 0.12);
    if (n.under) partial(s, at, hz(n.note + n.under), len + 1.1, 0.07 * n.gain, 'triangle', 0.15);
  },
  // 2021: a solid part seating
  (s, at, n, len) => {
    partial(s, at, hz(n.note), len + 0.45, 0.14 * n.gain, 'sine', 0.004);
    partial(s, at, hz(n.note - 12), len + 0.25, 0.08 * n.gain, 'triangle', 0.004);
    partial(s, at, hz(n.note) * 4, 0.07, 0.02 * n.gain, 'sine', 0.002);
  },
  // 2022: a window lit at night
  (s, at, n, len) => {
    partial(s, at, hz(n.note), len + 0.7, 0.12 * n.gain, 'sine', 0.008);
    partial(s, at, hz(n.note) * 3, len * 0.6 + 0.1, 0.016 * n.gain, 'sine', 0.006);
  },
  // 2025: quick plucks, several at once
  (s, at, n, len) => {
    partial(s, at, hz(n.note), len + 0.2, 0.11 * n.gain, 'triangle', 0.004);
    partial(s, at, hz(n.note + 12), len * 0.6, 0.035 * n.gain, 'sine', 0.004);
  },
  // 2026: all of them: a bell, and the octave under it
  (s, at, n, len) => {
    for (const [ratio, peak] of [[1, 0.13], [2, 0.04], [3.01, 0.012]]) partial(s, at, hz(n.note) * ratio, len + 1.2 / ratio, peak * n.gain, 'sine', 0.01);
    if (n.under) partial(s, at, hz(n.note + n.under), len + 0.9, 0.08 * n.gain, 'triangle', 0.06);
  },
];

// graph is { ctx, out }; `after` is seconds from now.
export function playNote(graph, stage, note, after = 0) {
  const { ctx } = graph;
  const at = ctx.currentTime + after;
  let { out } = graph;
  if (note.cut) {
    // broken off: nothing of it rings on past the refusal
    const gate = ctx.createGain();
    gate.gain.setValueAtTime(1, at + note.len);
    gate.gain.linearRampToValueAtTime(0, at + note.len + 0.03);
    gate.connect(out);
    out = gate;
  }
  PLAY[stage]({ ctx, out }, at, note, note.len);
}
