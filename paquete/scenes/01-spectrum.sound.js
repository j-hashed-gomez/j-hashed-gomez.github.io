// Stage 1's sound, all synthesised: the hum of the set, the pilot tone, the real block as
// square pulses at whatever volume the wheel is, the machine's report, the rewind, and the
// tube switching off. Every voice fades by itself if the frames stop coming.
import { tapeSamples } from '../core/audio.js';
import { clamp, smooth } from '../core/math.js';
import { BLOCK_BYTES, METER_FROM, WINDOW } from './01-spectrum.tape.js';

const PILOT_HZ = 3500000 / (2 * 2168);
const PILOT_PULSES = 900; // the lead tone tapeSamples puts before the data

// What should be heard at a given state: a gain per continuous voice.
export function mixAt(u, s) {
  const level = s.attempt ? 60 : s.level;
  const loudness = 0.008 + 0.075 * (level / 100);
  const leave = 1 - smooth(14.6, 15.6, u);
  const quiet = s.phase === 'error' || s.phase === 'done' || s.phase === 'rewind';
  return {
    hum: 0.035 * (1 - smooth(15.4, 17, u)),
    hiss: 0.006 * leave,
    pilot: s.phase === 'pilot' && !quiet ? loudness * (s.plan ? 0.8 : 0.55) * leave : 0,
    data: s.loading && s.phase === 'data' ? loudness * leave : 0,
    whir: s.phase === 'rewind' ? 0.09 * Math.sin(Math.PI * clamp(s.rewinding)) + 0.025 : 0,
    drive: 1 + 7 * clamp((level - WINDOW[1]) / 22),
  };
}

export function createSound() {
  let owner = null;
  let voices = null;
  let sources = [];
  let noise = null;
  let last = null;

  function noiseBuffer(ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 1986;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    return buffer;
  }

  function build({ ctx, out }) {
    owner = ctx;
    noise = noiseBuffer(ctx);
    const gain = (to = out) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g; };
    const filter = (type, freq, q, to) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; };
    const osc = (type, freq, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(to); o.start(); sources.push(o); };
    const loop = (buffer, to) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(to); s.start(); sources.push(s); };
    voices = { hum: gain(), hiss: gain(), pilot: gain(), data: gain(), whir: gain() };
    osc('sine', 50, voices.hum);
    osc('sine', 150.4, voices.hum);
    loop(noise, filter('bandpass', 5200, 0.6, voices.hiss));
    loop(noise, filter('bandpass', 1300, 5, voices.whir));
    // the loudspeaker: clips when the wheel is too high
    const clip = ctx.createWaveShaper();
    clip.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.5));
    clip.connect(filter('lowpass', 3400, 0.5, voices.pilot));
    const drive = ctx.createGain();
    drive.connect(clip);
    voices.drive = drive;
    osc('square', PILOT_HZ, drive);
    const samples = tapeSamples(BLOCK_BYTES, ctx.sampleRate);
    const lead = Math.round((PILOT_PULSES * 2168 * ctx.sampleRate) / 3500000);
    const block = ctx.createBuffer(1, samples.length - lead, ctx.sampleRate);
    block.getChannelData(0).set(samples.subarray(lead));
    loop(block, filter('lowpass', 3400, 0.5, voices.data));
  }

  function set(param, value) {
    const now = owner.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, 0.04);
    if (value > 0) param.setTargetAtTime(0, now + 0.5, 0.1);
  }

  function tone({ ctx, out }, after, from, to, length, peak, type = 'sine', attack = 0.006) {
    const at = ctx.currentTime + after;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + length);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, at + length);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + length + 0.05);
  }

  function knock({ ctx, out }, after, freq, length, peak, q = 1.4) {
    const at = ctx.currentTime + after;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + length);
    src.connect(f).connect(g).connect(out);
    src.start(at);
    src.stop(at + length + 0.05);
  }

  // Single events, by the second of the scene.
  function events(s) {
    const list = [
      { at: METER_FROM, play: (a) => knock(a, 0, 1800, 0.05, 0.12) },
      // switching off: a falling whistle and the soft thud of the degauss
      { at: 15.4, play: (a) => { tone(a, 0, 2400, 70, 0.7, 0.05); knock(a, 0.02, 140, 0.35, 0.5); } },
      // the pixels stand up, one row of clicks after another, over a swelling green drone
      { at: 15.7, play: (a) => {
        for (let k = 0; k < 26; k++) knock(a, k * 0.055, 900 + ((k * 0.618) % 1) * 2600, 0.035, 0.07, 4);
        tone(a, 0, 50, 100, 3.6, 0.09, 'sawtooth', 1.8);
        tone(a, 0.3, 150, 150.6, 3.4, 0.03, 'triangle', 1.6);
      } },
      { at: 18.2, play: (a) => [0, 0.34, 0.62, 0.86, 1.06].forEach((d, i) => { knock(a, d, 180 - i * 18, 0.22, 0.4); tone(a, d, 90 - i * 9, 36, 0.4, 0.13); }) },
    ];
    const p = s.plan;
    if (!p) return list;
    const click = (a) => { knock(a, 0, 3000, 0.03, 0.2); knock(a, 0.07, 1200, 0.05, 0.14); };
    list.push({ at: p.at, play: click });
    for (const run of [p.first, p.second]) {
      if (run) list.push({ at: run.sync, play: (a) => { tone(a, 0, 2620, 2620, 0.07, 0.04, 'square'); tone(a, 0.09, 2380, 2380, 0.08, 0.04, 'square'); } });
    }
    if (p.ok) list.push({ at: p.first.end, play: click });
    else {
      // the machine's report, then nothing
      list.push({ at: p.fail, play: (a) => { tone(a, 0, 392, 392, 0.14, 0.09, 'square'); knock(a, 0, 500, 0.08, 0.2); } });
      list.push({ at: p.rewind, play: (a) => { knock(a, 0, 700, 0.07, 0.35); tone(a, 0.05, 160, 900, 0.65, 0.03, 'sawtooth', 0.1); } });
      list.push({ at: p.rewind + 0.75, play: (a) => knock(a, 0, 600, 0.09, 0.35) });
      list.push({ at: p.second.end, play: click });
    }
    return list;
  }

  return {
    // graph is null while the sound is off.
    play(graph, u, s) {
      const from = last;
      last = u;
      if (!graph || !s) return;
      if (owner !== graph.ctx) build(graph);
      const mix = mixAt(u, s);
      for (const name of ['hum', 'hiss', 'pilot', 'data', 'whir']) set(voices[name].gain, mix[name]);
      voices.drive.gain.setTargetAtTime(mix.drive, owner.currentTime, 0.05);
      // events fire as the scene's clock passes them; a jump does not replay them
      if (from === null || u <= from || u - from > 0.5) return;
      for (const e of events(s)) if (e.at > from && e.at <= u) e.play(graph);
    },
    stop() {
      for (const s of sources) { try { s.stop(); } catch { /* already stopped */ } }
      if (voices) for (const v of Object.values(voices)) v.disconnect();
      sources = [];
      voices = noise = owner = null;
    },
  };
}
