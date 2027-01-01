// All sound is synthesised here. Nothing starts until the visitor turns it on.
import { packetAt } from './packet.js';

// Per era: two or three notes of a drone, filter opening and loudness.
const BEDS = [
  { notes: [55, 110], cut: 500, gain: 0.05, type: 'square' },
  { notes: [50, 100.4, 150], cut: 320, gain: 0.11, type: 'sawtooth' },
  { notes: [73.4, 110, 146.8], cut: 700, gain: 0.09, type: 'triangle' },
  { notes: [60, 120, 180.5], cut: 900, gain: 0.07, type: 'sawtooth' },
  { notes: [46.2, 69.3], cut: 600, gain: 0.1, type: 'sawtooth' },
  { notes: [32.7, 49], cut: 120, gain: 0.05, type: 'sine' }, // the monolith: almost silence
  { notes: [65.4, 98, 196], cut: 800, gain: 0.08, type: 'triangle' },
  { notes: [55, 82.4, 164.8, 246.9], cut: 1100, gain: 0.08, type: 'triangle' },
  { notes: [61.7, 92.5, 185], cut: 1200, gain: 0.085, type: 'sawtooth' },
  { notes: [65.4, 130.8, 196, 329.6], cut: 1600, gain: 0.09, type: 'triangle' },
];

// The tape as it sounded: pilot tone, sync, then one pulse pair per bit of the real block.
export function tapeSamples(bytes, rate) {
  const T = 1 / 3500000; // Spectrum clock period
  const pulses = [];
  for (let i = 0; i < 900; i++) pulses.push(2168);
  pulses.push(667, 735);
  for (const b of bytes) for (let bit = 7; bit >= 0; bit--) { const p = (b >> bit) & 1 ? 1710 : 855; pulses.push(p, p); }
  const length = Math.ceil(pulses.reduce((a, p) => a + p, 0) * T * rate);
  const out = new Float32Array(length);
  let at = 0;
  let level = 1;
  for (const p of pulses) {
    const next = at + p * T * rate;
    for (let i = Math.floor(at); i < Math.floor(next) && i < length; i++) out[i] = level;
    at = next;
    level = -level;
  }
  return out;
}

export function createAudio() {
  let ctx = null;
  let master, beds, tape, rush, rushGain, rushFilter;
  let on = false;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    const limit = ctx.createDynamicsCompressor();
    master.connect(limit).connect(ctx.destination);
    beds = BEDS.map((bed) => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = bed.cut;
      filter.connect(gain).connect(master);
      bed.notes.forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = bed.type;
        o.frequency.value = f;
        o.detune.value = (i % 2 ? 5 : -4);
        const g = ctx.createGain();
        g.gain.value = 1 / (i + 1.4);
        o.connect(g).connect(filter);
        o.start();
      });
      return gain;
    });
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    rush = ctx.createBufferSource();
    rush.buffer = noise;
    rush.loop = true;
    rushFilter = ctx.createBiquadFilter();
    rushFilter.type = 'bandpass';
    rushFilter.Q.value = 0.8;
    rushGain = ctx.createGain();
    rushGain.gain.value = 0;
    rush.connect(rushFilter).connect(rushGain).connect(master);
    rush.start();

    const samples = tapeSamples(packetAt(0).bytes, ctx.sampleRate);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 3200;
    tape = ctx.createGain();
    tape.gain.value = 0;
    source.connect(soft).connect(tape).connect(master);
    source.start();
  }

  const to = (param, value, tau = 0.25) => param.setTargetAtTime(value, ctx.currentTime, tau);

  function tone(freq, start, length, gain, type = 'sine', end = freq) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + start;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(end, t + length);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  return {
    get on() { return on; },
    // For scenes with their own sounds: nothing while the sound is off.
    graph() { return on && ctx ? { ctx, out: master } : null; },
    toggle() {
      if (!ctx) build();
      on = !on;
      if (on) ctx.resume();
      to(master.gain, on ? 0.8 : 0, 0.08);
      return on;
    },
    // Called every frame with where we are.
    update({ from, to: next, mix, stage, u, ownTape = false }) {
      if (!ctx || !on) return;
      // the silence before the monolith
      const hush = stage === 5 && u > 1.6 && u < 9.5 ? 0.06 : 1;
      beds.forEach((g, i) => {
        let v = 0;
        if (i === from) v += BEDS[i].gain * (1 - mix);
        if (i === next) v += BEDS[i].gain * mix;
        to(g.gain, v * hush, hush < 1 ? 0.6 : 0.25);
      });
      // a scene may play the tape itself
      to(tape.gain, stage === 0 && !ownTape ? 0.06 * (1 - mix) * Math.min(1, u / 2) : 0, 0.15);
      const surge = Math.sin(Math.PI * mix) ** 2;
      to(rushGain.gain, surge * 0.28, 0.12);
      to(rushFilter.frequency, 200 + surge * 2400, 0.12);
    },
    // A transition lands.
    hit() { if (on) { tone(90, 0, 0.9, 0.35, 'sine', 30); tone(1760, 0.02, 0.5, 0.03); } },
    // The visitor's action.
    act() { if (on) { [523, 784, 1047, 1568].forEach((f, i) => tone(f, i * 0.07, 0.7, 0.07, 'triangle')); } },
  };
}
