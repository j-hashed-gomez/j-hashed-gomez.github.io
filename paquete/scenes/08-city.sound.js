// The city's sound, all synthesised: requests being served, a building losing power and
// coming down, calls that nothing answers, the leap, the answer, and the city coming back.
import { FAIL, IMPACT, HEAL_SPEED, alarmAt } from './08-city.layout.js';

const chord = [220, 277.2, 329.6, 440, 554.4];
const rise = [330, 392, 440, 494, 587, 659, 784, 880, 988, 1175, 1319, 1568];

// The moments of a telling of it: [{ at, name, ... }], so that tests can read them.
export function events(s) {
  const list = [];
  // requests answered, one after another, until nothing does
  for (let k = 0; 1.7 + k * 0.43 < FAIL; k++) list.push({ at: 1.7 + k * 0.43, name: 'served', f: [880, 1175, 988][k % 3] });
  list.push({ at: FAIL, name: 'powerdown' }, { at: IMPACT, name: 'collapse' });
  // one knock for each link the alarm runs down
  for (let hop = 1; hop <= 4; hop++) if (alarmAt(hop) < s.land) list.push({ at: alarmAt(hop), name: 'hop', f: 330 - hop * 45 });
  for (let at = IMPACT + 0.4; at < s.land - 0.2; at += 1.4) list.push({ at, name: 'alarm' });
  for (const at of [FAIL + 0.3, FAIL + 1.3, FAIL + 3.3]) if (at < s.at) list.push({ at, name: 'call' });
  if (s.dead) list.push({ at: s.at + 0.05, name: 'call' }, { at: s.at + 1, name: 'call' }, { at: s.jump - 0.15, name: 'timeout' });
  list.push({ at: s.jump, name: 'leap' }, { at: s.land, name: 'land' }, { at: s.land + 0.16, name: 'flow' });
  rise.forEach((f, i) => list.push({ at: s.land + 0.25 + i * (95 / HEAL_SPEED / rise.length), name: 'relight', f }));
  list.push({ at: s.land + 2.5, name: 'ready' });
  list.push({ at: 14.4, name: 'leave' }, { at: 19.0, name: 'dock' });
  return list.sort((a, b) => a.at - b.at);
}

export function createSound() {
  let last = null;
  let owner = null;
  let noise = null;
  let hum = null;
  let key = '';
  let cache = [];

  function hiss(ctx) {
    if (owner === ctx) return noise;
    owner = ctx;
    hum = null;
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 8022;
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

  const play = {
    served: (a, e) => tone(a, 0, e.f, e.f, 0.12, 0.014, 'triangle'),
    powerdown: (a) => {
      // floor after floor, and then nothing until it hits
      tone(a, 0, 240, 34, 0.8, 0.13, 'sawtooth');
      for (let k = 0; k < 12; k++) grit(a, k * 0.055, 'bandpass', 3600 - k * 220, 900, 0.035, 0.08, 5);
    },
    collapse: (a) => {
      tone(a, 0, 74, 24, 2.2, 0.72);
      grit(a, 0, 'highpass', 1800, 900, 0.18, 0.22);
      grit(a, 0, 'lowpass', 900, 50, 2.2, 0.5);
      grit(a, 0.06, 'bandpass', 500, 160, 1.4, 0.18, 1.2, 0.1);
      for (let k = 0; k < 16; k++) grit(a, 0.05 + ((k * 0.618) % 1) * 1.1, 'bandpass', 1100 + ((k * 0.382) % 1) * 2400, 500, 0.06, 0.05, 4);
    },
    hop: (a, e) => { tone(a, 0, e.f, e.f * 0.7, 0.22, 0.07, 'triangle'); grit(a, 0, 'bandpass', 1500, 600, 0.06, 0.05, 6); },
    // two soft notes, never shrill
    alarm: (a) => { tone(a, 0, 587, 587, 0.3, 0.03, 'sine', 0.04); tone(a, 0.34, 440, 440, 0.42, 0.03, 'sine', 0.04); },
    // dry: nothing comes back
    call: (a) => { tone(a, 0, 1320, 1320, 0.07, 0.07, 'square', 0.002); },
    timeout: (a) => { tone(a, 0, 196, 98, 0.35, 0.09, 'square'); },
    leap: (a) => grit(a, 0, 'bandpass', 300, 2600, 0.85, 0.13, 1.4, 0.5),
    land: (a) => {
      tone(a, 0, 98, 40, 0.8, 0.45);
      grit(a, 0, 'lowpass', 700, 80, 0.5, 0.25);
      tone(a, 0.08, 659, 659, 0.3, 0.06, 'triangle');
      tone(a, 0.2, 988, 988, 0.5, 0.06, 'triangle');
      chord.forEach((f, i) => tone(a, 0.35 + i * 0.07, f, f * 1.002, 3.4, 0.028, 'sine', 0.8));
    },
    flow: (a) => grit(a, 0, 'bandpass', 500, 2200, 2.4, 0.07, 0.8, 0.9),
    relight: (a, e) => tone(a, 0, e.f, e.f, 0.7, 0.022, 'triangle'),
    ready: (a) => { tone(a, 0, 880, 880, 0.25, 0.035, 'sine'); tone(a, 0.12, 1319, 1319, 0.5, 0.035, 'sine'); },
    leave: (a) => {
      grit(a, 0, 'bandpass', 180, 1600, 3.0, 0.14, 1, 1.2);
      for (let k = 0; k < 20; k++) tone(a, 0.5 + k * 0.17, 330 * Math.pow(2, (k % 5) / 6), 330 * Math.pow(2, (k % 5) / 6), 0.1, 0.012, 'triangle');
    },
    dock: (a) => { tone(a, 0, 123.5, 92.5, 0.5, 0.18); [370, 494, 740].forEach((f, i) => tone(a, i * 0.05, f, f, 0.8, 0.025, 'triangle')); },
  };

  // the traffic of a city far below: held only while the scene keeps asking for it
  function traffic({ ctx, out }, level) {
    const buffer = hiss(ctx);
    if (!hum) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(out);
      src.start();
      hum = { src, gain };
    }
    const g = hum.gain.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setTargetAtTime(level, ctx.currentTime, 0.2);
    g.setTargetAtTime(0, ctx.currentTime + 0.35, 0.3);
  }

  return {
    // graph is null while the sound is off.
    play(graph, u, s) {
      const from = last;
      last = u;
      if (!graph) return;
      traffic(graph, u > FAIL + 0.8 && u < s.land ? 0.015 : 0.07);
      if (from === null || u <= from || u - from > 0.5) return;
      const k = `${s.at}:${s.value}`;
      if (k !== key) { key = k; cache = events(s); }
      for (const e of cache) if (e.at > from && e.at <= u) play[e.name](graph, e);
    },
    dispose() {
      try { hum?.src.stop(); } catch { /* already stopped */ }
      hum = null;
    },
  };
}
