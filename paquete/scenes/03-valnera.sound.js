// The sound of stage 3, all synthesised: paper on water, a dry stamp and a shutter for the
// refusal, a warm chord when the letter is taken in, and the riffle of them filing away.
// Everything is an event that fires as the scene's clock passes it.
import { T451, outcome } from './03-valnera.plan.js';

export function events(decision) {
  const plan = outcome(decision);
  const list = [];
  const add = (at, kind, a = 0, b = 0) => list.push({ at, kind, a, b });
  // the river: overlapping swells of rustle, quieter while your window is shut
  for (let k = 0; k < 60; k++) {
    const u = k * 0.24 - 0.2;
    if (u > 14.2) break;
    const shut = u > T451 && u < plan.retry + 0.6;
    add(u, 'rush', 1500 + ((k * 0.618) % 1) * 1400, (shut ? 0.45 : 1) * Math.min(1, (u + 0.5) / 2) * (u > 12.5 ? 0.6 : 1));
    add(u + ((k * 0.377) % 1) * 0.24, 'paper', 2600 + ((k * 0.71) % 1) * 3000, 0.4 + ((k * 0.29) % 1) * 0.6);
  }
  add(T451 - 0.05, 'shutter');
  add(T451 + 0.18, 'stamp', 1);
  for (const late of [0.45, 0.75, 1.1]) add(T451 + late, 'junk', T451 + late);
  for (const refused of plan.early) add(refused, 'stamp', 0.8);
  for (let k = 1; k <= 6; k++) add(T451 + k * 0.13, 'tick', 900 + k * 60);
  add(plan.retry, 'knock');
  add(plan.retry + 0.4, 'rise');
  add(plan.retry + 0.6, 'chord');
  // filing: faster and faster, then one relay after another as the racks take them
  let at = 13.3;
  for (let k = 0; k < 40; k++) {
    at += 0.16 * Math.pow(0.95, k) + 0.02;
    add(at, 'paper', 1800 + (k % 7) * 420, 1.1);
    if (k > 14 && k % 2 === 0) add(at + 0.4, 'relay', 2200 + (k % 5) * 300);
  }
  return list.sort((a, b) => a.at - b.at);
}

export function createSound() {
  let last = null;
  let owner = null;
  let noise = null;
  let key = null;
  let cache = [];

  function hiss(ctx) {
    if (owner === ctx) return noise;
    owner = ctx;
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 2008;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    return noise;
  }

  function envelope(g, at, attack, peak, length) {
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, at + length);
  }

  function tone({ ctx, out }, after, freq, end, length, peak, type = 'sine', attack = 0.006) {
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

  function grit({ ctx, out }, after, type, freq, end, length, peak, q = 0.7, attack = 0.003) {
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
    src.start(at, (freq % 11) * 0.13);
    src.stop(at + length + 0.05);
  }

  const play = {
    rush: (s, e) => grit(s, 0, 'bandpass', e.a, e.a * 0.8, 0.6, 0.05 * e.b, 0.6, 0.25),
    paper: (s, e) => grit(s, 0, 'highpass', e.a, e.a * 1.3, 0.05, 0.05 * e.b, 0.8),
    shutter: (s) => {
      for (let k = 0; k < 7; k++) grit(s, k * 0.026, 'bandpass', 1900 - k * 160, 700, 0.05, 0.14, 5);
      grit(s, 0.2, 'lowpass', 900, 80, 0.5, 0.5);
      tone(s, 0.2, 130, 46, 0.45, 0.35);
      tone(s, 0.2, 411, 396, 0.7, 0.04, 'triangle');
    },
    stamp: (s, e) => {
      grit(s, 0, 'lowpass', 2400, 180, 0.11, 0.55 * e.a);
      tone(s, 0, 190, 62, 0.16, 0.4 * e.a);
      tone(s, 0.14, 196, 185, 0.22, 0.09 * e.a, 'square');
    },
    junk: (s, e) => {
      grit(s, 0, 'bandpass', 700, 300, 0.09, 0.16, 2);
      tone(s, 0.02, 300 + (e.a % 1) * 200, 110, 0.3, 0.07, 'triangle');
      tone(s, 0.75, 520, 900, 0.09, 0.05); // a small, final plop
    },
    tick: (s, e) => tone(s, 0, e.a, e.a, 0.04, 0.025, 'square'),
    knock: (s) => { tone(s, 0, 240, 170, 0.09, 0.25); tone(s, 0.14, 260, 180, 0.09, 0.25); },
    rise: (s) => { for (let k = 0; k < 10; k++) grit(s, k * 0.05, 'bandpass', 700 + k * 130, 900 + k * 130, 0.06, 0.09, 6); },
    chord: (s) => {
      [196, 293.66, 392, 493.88, 587.33, 880].forEach((freq, i) => {
        tone(s, i * 0.05, freq, freq, 2.6 - i * 0.15, 0.06 / (1 + i * 0.25), i < 3 ? 'triangle' : 'sine', 0.09);
        tone(s, i * 0.05, freq * 1.004, freq * 1.004, 2.2, 0.018, 'sine', 0.2);
      });
    },
    relay: (s, e) => { grit(s, 0, 'bandpass', e.a, e.a * 0.8, 0.018, 0.09, 6); tone(s, 0.004, e.a * 0.5, e.a * 0.5, 0.05, 0.012); },
  };

  return {
    // graph is null while the sound is off.
    play(graph, u, decision) {
      const from = last;
      last = u;
      if (!graph || from === null || u <= from || u - from > 0.5) return;
      const next = decision ? `${decision.by}:${decision.tries ?? decision.at}` : '';
      if (next !== key) { key = next; cache = events(decision); }
      if (!cache.length) cache = events(decision);
      for (const e of cache) if (e.at > from && e.at <= u) play[e.kind](graph, e);
    },
  };
}
