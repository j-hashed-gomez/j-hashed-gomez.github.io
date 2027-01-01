// All sound is synthesised here and mixed here. Whether it is wanted is for core/sound-switch.js;
// until the browser lets the context run, nothing is put on its clock.
//
// Every sound runs on a channel: a scene's own, the motif of a stage, the drone under it. A
// scene is handed { ctx, out } for its channel, where ctx remembers what it started, so a
// channel can be closed with all that was scheduled on it: on a jump, on leaving a stage, on
// mute, on a hidden tab and after the end. The next one is a new ctx, and scenes rebuild.
import { packetAt } from './packet.js';
import { TOTAL } from './timeline.js';
import { MIX } from './mix.js';
import { score, playNote, phrase } from './music.js';

// Per era: the notes of a drone, filter opening and loudness. All of them reach above 120 Hz,
// so that a telephone has something of each; the first note, the strongest, is never the lowest.
const BEDS = [
  { notes: [130.8, 65.4], cut: 600, gain: 0.04, type: 'square' },
  { notes: [261.6, 392.4, 65.4], cut: 1100, gain: 0.08, type: 'sawtooth' },
  { notes: [98, 146.8, 196], cut: 900, gain: 0.08, type: 'triangle' },
  { notes: [130.8, 196.5, 65.4], cut: 900, gain: 0.05, type: 'sawtooth' },
  { notes: [87.3, 130.8, 174.9], cut: 700, gain: 0.06, type: 'sawtooth' },
  { notes: [196, 293.7, 65.4], cut: 900, gain: 0.05, type: 'triangle' }, // the monolith: almost silence
  { notes: [98, 146.8, 196], cut: 900, gain: 0.07, type: 'triangle' },
  { notes: [110, 164.8, 55, 246.9], cut: 1100, gain: 0.07, type: 'triangle' },
  { notes: [110, 164.8, 55, 277.2], cut: 1100, gain: 0.06, type: 'sawtooth' },
  { notes: [130.8, 196, 65.4, 293.7], cut: 1400, gain: 0.08, type: 'triangle' },
];

const BED = 0.5; // the drones sit under everything else, with room between them and the actions
const AHEAD = 0.12; // notes are put on the audio clock this long before they are due
const TAIL = 4; // seconds a stage left behind is given to ring out
const END_RING = 9; // seconds after the end before everything is let go
const ENTRY = 1.2; // seconds the sound takes to come in: never as a blow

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

// Straight up to `knee`, then bending so that nothing ever passes `top`.
export const soft = (x, knee = 0.5, top = 0.82) => (Math.abs(x) <= knee ? x
  : Math.sign(x) * (knee + (top - knee) * Math.tanh((Math.abs(x) - knee) / (top - knee))));

export function createAudio() {
  let ctx = null;
  let bus, master, noise;
  let on = false;
  let ran = false; // it has come in since it was last held back
  const channels = new Map();
  const counts = { live: 0, channels: 0 };
  let place = null; // { t, stage, u } of the last frame
  let jumped = false;
  let edge = 0; // up to where the motif has been put on the clock
  let ended = null; // when the end was reached, on the audio clock

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    bus = ctx.createGain();
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 38;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16;
    glue.knee.value = 10;
    glue.ratio.value = 3;
    glue.attack.value = 0.004;
    glue.release.value = 0.25;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => soft(i / 1024 - 1));
    master = ctx.createGain();
    master.gain.value = 0;
    const makeup = ctx.createGain();
    makeup.gain.value = 1.45; // brings the journey to about -18 LUFS; the ceiling catches the peaks
    bus.connect(low).connect(glue).connect(makeup).connect(ceiling).connect(master).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => (document.hidden ? silence() : wake()));
    // the browser may let it run later, or take it away
    ctx.onstatechange = () => {
      if (!running()) ran = false;
      else if (!ran && on && !hidden()) enter();
      audio.onchange?.();
    };
  }
  const hidden = () => typeof document !== 'undefined' && !!document.hidden;
  const running = () => !!ctx && (ctx.state ?? 'running') === 'running';
  function enter() {
    ran = true;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(0, now);
    master.gain.linearRampToValueAtTime(1, now + ENTRY);
  }

  const quietly = (run) => { try { run()?.catch?.(() => {}); } catch { /* the context will not */ } };
  const to = (param, value, tau = 0.25) => param.setTargetAtTime(value, ctx.currentTime, tau);

  // body: how much of the lowest octaves is said again higher up, for small speakers
  function open(name, level, lowpass, body = 0, shelf = 0) {
    let c = channels.get(name);
    if (c) return c;
    const input = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gate = ctx.createGain();
    gate.gain.value = level;
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 130;
    low.gain.value = shelf;
    input.connect(filter).connect(low).connect(gate).connect(bus);
    if (body) {
      const deep = ctx.createBiquadFilter();
      deep.type = 'lowpass';
      deep.frequency.value = 110;
      const bend = ctx.createWaveShaper();
      bend.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 6) * 0.3);
      const above = ctx.createBiquadFilter();
      above.type = 'highpass';
      above.frequency.value = 140;
      const amount = ctx.createGain();
      amount.gain.value = body;
      input.connect(deep).connect(bend).connect(above).connect(amount).connect(filter);
    }
    const sources = new Set();
    const keep = (node) => {
      sources.add(node);
      counts.live++;
      node.addEventListener('ended', () => { if (sources.delete(node)) counts.live--; });
      return node;
    };
    const own = {
      get currentTime() { return ctx.currentTime; },
      get sampleRate() { return ctx.sampleRate; },
      get destination() { return input; },
      createOscillator: () => keep(ctx.createOscillator()),
      createBufferSource: () => keep(ctx.createBufferSource()),
    };
    for (const m of ['createGain', 'createBiquadFilter', 'createWaveShaper', 'createBuffer', 'createDelay']) own[m] = (...a) => ctx[m](...a);
    c = { graph: { ctx: own, out: input }, gate, sources };
    channels.set(name, c);
    counts.channels++;
    return c;
  }

  // Fade a channel out over a few milliseconds and stop all it holds or has yet to play.
  function close(name) {
    const c = channels.get(name);
    if (!c) return;
    channels.delete(name);
    counts.channels--;
    const now = ctx.currentTime;
    c.gate.gain.setTargetAtTime(0, now, 0.012);
    for (const s of c.sources) { try { s.stop(now + 0.09); } catch { /* not started, or over */ } }
    counts.live -= c.sources.size;
    c.sources.clear();
    const last = ctx.createConstantSource();
    last.offset.value = 0;
    last.connect(c.gate);
    last.onended = () => { c.gate.disconnect(); last.disconnect(); };
    last.start();
    last.stop(now + 0.12);
  }
  // The three kinds of channel a stage has, trimmed by the table.
  const sceneOf = (i) => open(`scene${i}`, MIX[i].level * MIX[i].scene, MIX[i].low, MIX[i].body, MIX[i].shelf);
  const motifOf = (i) => open(`motif${i}`, MIX[i].level * MIX[i].music, 9000);
  const closeAll = (keep = () => false) => { for (const name of [...channels.keys()]) if (!keep(name)) close(name); };

  let idle = 0;
  function silence() {
    if (!ctx) return;
    to(master.gain, 0, 0.02);
    closeAll();
    place = ended = null;
    clearTimeout(idle);
    idle = setTimeout(() => { if (!on || (typeof document !== 'undefined' && document.hidden)) quietly(() => ctx.suspend()); }, 250);
  }
  function wake() {
    if (!on) return;
    clearTimeout(idle);
    // (one that already runs will not say so again)
    if (running()) enter(); else quietly(() => ctx.resume());
  }

  // The drone of a stage, made when it is first wanted.
  function bed(i) {
    let c = channels.get(`bed${i}`);
    if (c) return c;
    const b = BEDS[i];
    c = open(`bed${i}`, 0, b.cut, 0, -7);
    b.notes.forEach((f, k) => {
      const o = c.graph.ctx.createOscillator();
      o.type = b.type;
      o.frequency.value = f;
      o.detune.value = k % 2 ? 5 : -4;
      const g = ctx.createGain();
      g.gain.value = 1 / (k + 1.4);
      o.connect(g).connect(c.graph.out);
      o.start();
    });
    return c;
  }

  // A noise that holds while it is asked for: the rush of a transition, or the tape.
  function held(name, make, level, lowpass) {
    let c = channels.get(name);
    if (!c) {
      if (level <= 0) return null;
      c = open(name, 0, lowpass);
      make(c);
    }
    to(c.gate.gain, level, 0.12);
    return c;
  }
  const loop = (c, buffer, into) => {
    const s = c.graph.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(into);
    s.start();
  };
  function rush(surge) {
    const c = held('rush', (made) => {
      made.band = ctx.createBiquadFilter();
      made.band.type = 'bandpass';
      made.band.Q.value = 0.8;
      made.band.connect(made.graph.out);
      loop(made, noise, made.band);
    }, surge * 0.07, 2600);
    if (c) to(c.band.frequency, 220 + surge * 1300, 0.12);
    if (c && surge <= 0) close('rush');
  }
  // only for when the scene that plays the tape itself could not be loaded
  function tape(level) {
    held('tape', (made) => {
      const samples = tapeSamples(packetAt(0).bytes, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      loop(made, buffer, made.graph.out);
    }, level, 3200);
    if (level <= 0) close('tape');
  }

  // One-off sounds of the engine itself.
  function tone(freq, start, length, gain, type = 'sine', end = freq) {
    const { ctx: own, out } = open('fx', 1, 12000).graph;
    const o = own.createOscillator();
    const g = own.createGain();
    const t = ctx.currentTime + start;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(end, t + length);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  const audio = {
    get on() { return on; },
    // sounding, or able to: wanted and let by the browser
    get running() { return on && running(); },
    onchange: null,
    // turn it on without asking the browser: where it may play at once, it will
    start() {
      if (on) return;
      if (!ctx) build();
      on = true;
      if (running() && !hidden()) enter();
    },
    // within a gesture
    unlock() { if (on && !hidden()) wake(); },
    // what is sounding or waiting to: for checks
    get nodes() { return { ...counts }; },
    // For a scene with sounds of its own: its channel, or nothing while there is to be none.
    graph(i = place?.stage ?? 0) {
      if (!on || !running() || jumped || ended === Infinity) return null;
      return sceneOf(i).graph;
    },
    toggle() {
      if (!ctx) build();
      on = !on;
      if (on) wake(); else silence();
      return on;
    },
    // Called every frame with where we are.
    update({ t, from, to: next, mix, stage, u, ownTape = false, decision = null }) {
      if (!on || !running() || hidden()) return;
      const step = place ? t - place.t : 0;
      jumped = !!place && (step < -0.001 || step > 0.5);
      const entered = !place || place.stage !== stage;
      // after a jump nothing of where we were goes on; the drones cross over by themselves
      if (jumped) closeAll((name) => name.startsWith('bed'));
      if (entered || jumped) edge = u;
      place = { t, stage, u };

      // the end: ring out, then let everything go
      if (t >= TOTAL - 0.001) {
        if (ended === null) ended = ctx.currentTime;
        if (ctx.currentTime - ended > END_RING) { ended = Infinity; closeAll(); }
        if (ended === Infinity) return;
      } else ended = null;

      // the silence before the monolith
      const hush = stage === 5 && u > 1.6 && u < 9.5 ? 0.12 : 1;
      const dusk = 1 - Math.min(1, Math.max(0, (t - (TOTAL - 5)) / 4.5));
      for (let i = 0; i < BEDS.length; i++) {
        let level = 0;
        if (i === from) level += BEDS[i].gain * (1 - mix);
        if (i === next) level += BEDS[i].gain * (from === next ? 1 : mix);
        level *= BED * hush * dusk * MIX[i].level * MIX[i].bed;
        if (level > 0) to(bed(i).gate.gain, level, hush < 1 ? 0.6 : 0.25);
        else if (channels.has(`bed${i}`)) close(`bed${i}`);
      }
      // a stage left behind rings out, then is released
      closeAll((name) => {
        const m = name.match(/^(?:scene|motif)(\d)$/);
        return !m || Number(m[1]) === stage || (Number(m[1]) === stage - 1 && u < TAIL);
      });
      rush(Math.sin(Math.PI * mix) ** 2);
      // a scene may play the tape itself
      tape(stage === 0 && !ownTape ? 0.06 * (1 - mix) * Math.min(1, u / 2) : 0);

      if (jumped) return;
      const until = u + AHEAD;
      for (const n of score(stage, decision)) {
        if (n.at > edge && n.at <= until) playNote(motifOf(stage).graph, stage, n, Math.max(0, n.at - u));
      }
      edge = Math.max(edge, until);
    },
    // A transition lands.
    hit() {
      if (!on || !running() || jumped) return;
      tone(110, 0, 0.9, 0.16, 'sine', 45);
      tone(330, 0, 0.35, 0.07, 'triangle', 165); // so that a telephone hears it land too
      tone(1568, 0.02, 0.5, 0.015);
    },
    // The visitor's action, where the scene has no answer of its own: the motif's first step.
    act() {
      if (!on || !running() || !place) return;
      const { graph } = motifOf(place.stage);
      for (const n of phrase(place.stage, 0, 0, 2, 0.22)) playNote(graph, place.stage, n, n.at);
    },
  };
  return audio;
}
