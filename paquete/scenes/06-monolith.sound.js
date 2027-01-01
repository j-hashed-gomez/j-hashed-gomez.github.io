// The Monolith's sound, all synthesised: nothing, a blow, a heavier one, the burst, and then
// many small things falling into step. Events fire as the scene's clock passes them.
import { FIRST, SECOND, BURST, ORDER, TRAVEL, SETTLED, SCALES, PEEL, STEP, LAY, LAYERS, REBORN, dieAt } from './06-monolith.layout.js';

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const note = (step, base = 220) => base * Math.pow(2, SCALE[step % SCALE.length] / 12);

export function createSound(docks) {
  let last = null;
  let noise = null;
  let owner = null;

  function hiss(ctx) {
    if (owner === ctx) return noise;
    owner = ctx;
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 6066;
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

  function grit({ ctx, out }, after, type, freq, end, length, peak, q = 0.7, attack = 0.004) {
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

  // a blow on something far too big: most of it is felt, not heard
  function blow(a, weight) {
    tone(a, 0, 68, 27, 1.5, 0.55 * weight);
    tone(a, 0.01, 41, 38, 3.2, 0.2 * weight);
    grit(a, 0, 'lowpass', 420, 55, 0.8, 0.55 * weight);
    for (let k = 0; k < 6; k++) grit(a, 0.02 + k * k * 0.012, 'bandpass', 2600 - k * 260, 900, 0.05, 0.1 * weight * (1 - k / 8), 3);
    // the echo off the plain
    grit(a, 0.42, 'lowpass', 240, 60, 1.6, 0.12 * weight);
  }

  function strain(a) {
    tone(a, 0, 36, 92, BURST - SECOND - 0.12, 0.2, 'sawtooth', 0.9);
    tone(a, 0, 54, 139, BURST - SECOND - 0.12, 0.09, 'triangle', 0.9);
    let at = 0.1;
    for (let k = 0; k < 14; k++) {
      at += 0.17 * Math.pow(0.86, k);
      grit(a, at, 'bandpass', 1500 + (k % 4) * 500, 700, 0.045, 0.08 + k * 0.006, 6);
    }
  }

  function burst(a) {
    tone(a, 0, 110, 22, 2.8, 0.7);
    grit(a, 0, 'lowpass', 6000, 120, 2.6, 0.5);
    grit(a, 0.03, 'highpass', 2500, 5200, 1.1, 0.12);
    // glass: many small bright things
    for (let k = 0; k < 34; k++) {
      const after = 0.02 + ((k * 0.618) % 1) * ((k * 0.618) % 1) * 1.4;
      const freq = 1700 + ((k * 0.3819) % 1) * 5200;
      tone(a, after, freq, freq * 0.985, 0.25 + ((k * 0.77) % 1) * 0.7, 0.018);
    }
    // and the held breath
    [220, 329.6, 440, 554.4, 659.3].forEach((f, i) => tone(a, 0.9 + i * 0.06, f, f * 1.002, 3.2, 0.016, 'sine', 1.1));
  }

  function events(s) {
    const b = s + BURST;
    const list = [
      { at: s + 0.45, play: (a) => grit(a, 0, 'bandpass', 300, 1500, 0.32, 0.08, 1.2, 0.25) },
      { at: s + FIRST, play: (a) => blow(a, 0.75) },
      { at: s + 1.75, play: (a) => grit(a, 0, 'bandpass', 260, 1900, 0.32, 0.12, 1.2, 0.25) },
      { at: s + SECOND, play: (a) => blow(a, 1.15) },
      { at: s + SECOND + 0.05, play: strain },
      { at: b, play: burst },
    ];
    // every service clicks into place
    for (const d of docks) {
      list.push({ at: b + ORDER + d.delay + TRAVEL * 0.86, play: (a) => {
        tone(a, 0, note(d.depth, 440), note(d.depth, 440), 0.16, 0.022, 'triangle');
        grit(a, 0, 'bandpass', 3200, 2400, 0.02, 0.03, 4);
      } });
    }
    // a service grows: a short rising run, replica after replica
    for (const at of SCALES) {
      for (let k = 0; k < 7 && b + at + k * 0.22 < 18.8; k++) {
        list.push({ at: b + at + k * 0.22, play: (a) => tone(a, 0, note(k, 660), note(k, 660), 0.14, 0.02, 'triangle') });
      }
    }
    // then it works: a steady, quiet figure for as long as the scene lasts
    const figure = [0, 4, 2, 5, 3, 6, 2, 4];
    for (let k = 0; b + SETTLED - 0.4 + k * 0.36 < 18.8; k++) {
      list.push({ at: b + SETTLED - 0.4 + k * 0.36, play: (a) => {
        const f = note(figure[k % figure.length], 330);
        tone(a, 0, f, f, 0.5, 0.026, 'sine', 0.006);
        tone(a, 0, f * 4, f * 4, 0.07, 0.006);
        if (k % 4 === 0) tone(a, 0, 82.4, 80, 0.7, 0.09);
      } });
    }
    // one service dies, low and short, and another comes up in its place
    const died = dieAt(s);
    list.push({ at: died, play: (a) => { tone(a, 0, 190, 70, 0.6, 0.07, 'triangle'); grit(a, 0, 'lowpass', 900, 150, 0.4, 0.06); } });
    for (let k = 0; k < 4; k++) list.push({ at: died + REBORN + k * 0.22, play: (a) => tone(a, 0, note(k, 523), note(k, 523), 0.18, 0.025, 'triangle') });
    // each frame snaps shut on its beat, a step higher than the one under it
    LAYERS.forEach((_, l) => list.push({ at: PEEL + l * STEP + LAY, play: (a) => {
      grit(a, 0, 'bandpass', 2400, 1600, 0.05, 0.09, 5);
      tone(a, 0, note(l, 220), note(l, 220) * 0.99, 0.2, 0.05, 'triangle', 0.003);
    } }));
    return list;
  }

  let cache = null;
  let key = null;
  return {
    // graph is null while the sound is off; strike is null until the blow is decided.
    play(graph, u, strike) {
      const from = last;
      last = u;
      if (!graph || strike === null || from === null || u <= from || u - from > 0.5) return;
      if (key !== strike) { key = strike; cache = events(strike); }
      for (const e of cache) if (e.at > from && e.at <= u) e.play(graph);
    },
  };
}
