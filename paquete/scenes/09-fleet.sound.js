// The ensemble, all synthesised: destinations coming up, each rank of copies on its note,
// a voice more for each lane as it is served, knocks while one of them is flooded, and
// one chord for all of them at once. At the end the five voices close into one.
import { SPLIT, RANK, PERIOD, DEPART, LANE, SECOND, secondBeat } from './09-fleet.layout.js';

const VOICES = [220, 277.18, 329.63, 415.3, 493.88]; // one to a lane

// The moments of a telling of it: [{ at, name, ... }], so that tests can read them.
export function events(s) {
  const list = [{ at: 1.7, name: 'rise' }];
  for (let row = 0; row < 3; row++) list.push({ at: SPLIT + row * RANK, name: 'rank', f: VOICES[[0, 2, 4][row]] });
  list.push({ at: s.at, name: 'stroke' });
  if (s.poor) {
    for (let q = 0; q < 6; q++) list.push({ at: s.at + 0.85 + q * 0.09, name: 'knock' });
    list.push({ at: s.at + 1, name: 'retry' }, { at: s.again, name: 'stroke' }, { at: s.again + 0.1, name: 'run' });
  } else {
    LANE.forEach((_, i) => list.push({ at: s.at + 0.25 + i * 0.1, name: 'voice', f: VOICES[i] }));
  }
  list.push({ at: s.land, name: 'all' });
  if (secondBeat(s)) list.push({ at: s.land + SECOND, name: 'report' });
  for (let at = s.land + PERIOD; at < DEPART - 0.1; at += PERIOD) list.push({ at, name: 'measure' });
  LANE.forEach((_, i) => list.push({ at: DEPART + 0.15 + i * 0.22, name: 'fold', f: VOICES[4 - i] * 2 }));
  list.push({ at: DEPART + 1.4, name: 'braid' });
  return list.sort((a, b) => a.at - b.at);
}

export function createSound() {
  let last = null;
  let key = '';
  let cache = [];
  let owner = null;
  let noise = null;

  function hiss(ctx) {
    if (owner === ctx) return noise;
    owner = ctx;
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 2025;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    return noise;
  }
  function envelope(g, at, attack, peak, length) {
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, at + length);
  }
  function tone({ ctx, out }, after, freq, end, length, peak, type = 'sine', attack = 0.008) {
    const at = ctx.currentTime + after;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(end, at + length);
    envelope(g, at, attack, peak, length);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + length + 0.05);
  }
  function air({ ctx, out }, after, type, freq, end, length, peak, q = 0.8, attack = 0.01) {
    const at = ctx.currentTime + after;
    const src = ctx.createBufferSource();
    src.buffer = hiss(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, at);
    filter.frequency.exponentialRampToValueAtTime(end, at + length);
    const g = ctx.createGain();
    envelope(g, at, attack, peak, length);
    src.connect(filter).connect(g).connect(out);
    src.start(at, (freq % 7) * 0.2);
    src.stop(at + length + 0.05);
  }
  const pluck = (a, after, f, peak) => { tone(a, after, f, f, 0.7, peak, 'triangle'); tone(a, after, f * 2, f * 2, 0.25, peak * 0.4); };

  const play = {
    rise: (a) => { tone(a, 0, 41, 62, 1.4, 0.16, 'sine', 0.4); air(a, 0, 'lowpass', 120, 600, 1.3, 0.08, 0.7, 0.5); },
    rank: (a, e) => { for (let i = 0; i < 3; i++) pluck(a, i * 0.035, e.f * [1, 1.5, 2][i], 0.05); },
    stroke: (a) => { air(a, -0, 'bandpass', 900, 3200, 0.28, 0.08, 1.2, 0.12); tone(a, 0.05, 147, 110, 0.3, 0.09); },
    voice: (a, e) => pluck(a, 0, e.f, 0.045),
    knock: (a) => { tone(a, 0, 116, 70, 0.14, 0.16, 'square', 0.002); air(a, 0, 'lowpass', 700, 200, 0.1, 0.08); },
    retry: (a) => tone(a, 0, 1245, 1245, 0.08, 0.045, 'square', 0.002),
    run: (a) => { for (let i = 0; i < 12; i++) pluck(a, i * 0.1, VOICES[i % 5] * (i > 4 ? 2 : 1), 0.024); },
    all: (a) => {
      tone(a, 0, 73, 36.7, 1.5, 0.5);
      air(a, 0, 'lowpass', 1600, 120, 0.5, 0.2);
      VOICES.forEach((f) => { pluck(a, 0, f * 2, 0.04); tone(a, 0, f, f * 1.002, 2.8, 0.035, 'sine', 0.03); });
    },
    measure: (a) => { tone(a, 0, 73, 55, 0.4, 0.16); VOICES.forEach((f, i) => tone(a, i * 0.07, f * 2, f * 2, 0.22, 0.016, 'triangle')); },
    report: (a) => { VOICES.forEach((f, i) => pluck(a, i * 0.05, f * 2, 0.03)); tone(a, 0.5, 110, 55, 0.9, 0.22); },
    fold: (a, e) => tone(a, 0, e.f, e.f / 2, 0.8, 0.035, 'triangle', 0.02),
    braid: (a) => {
      // five voices slide into one
      VOICES.forEach((f, i) => tone(a, 0, f * (1 + (i - 2) * 0.012), 220, 3.4, 0.03, 'sawtooth', 1.4));
      air(a, 0, 'bandpass', 240, 2200, 3.2, 0.12, 1.1, 2.2);
    },
  };

  return {
    // graph is null while the sound is off.
    play(graph, u, s) {
      const from = last;
      last = u;
      if (!graph || from === null || u <= from || u - from > 0.5) return;
      const k = `${s.at}:${s.value}`;
      if (k !== key) { key = k; cache = events(s); }
      for (const e of cache) if (e.at > from && e.at <= u) play[e.name](graph, e);
    },
    dispose() { owner = noise = null; },
  };
}
