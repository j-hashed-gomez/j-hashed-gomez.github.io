// The image's sound, all synthesised: pieces drawing together, a deeper or higher lock for
// each layer, the clank of one that cannot seat, a chord and a watch movement when it runs,
// and floor after floor set down as it leaves.
import { landings, runsAt, FLIGHT, LEAVE } from './07-openshift.plan.js';

const NOTES = [55, 65.4, 82.4, 98, 123.5]; // base to configuration

export function createSound() {
  let last = null;
  let noise = null;
  let owner = null;

  function hiss(ctx) {
    if (owner === ctx) return noise;
    owner = ctx;
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 7077;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    return noise;
  }
  function envelope(g, at, attack, peak, length) {
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, at + length);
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
  function grit({ ctx, out }, after, type, freq, end, length, peak, q = 0.8, attack = 0.003) {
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
    src.start(at, (freq % 11) * 0.1);
    src.stop(at + length + 0.05);
  }

  // a heavy part seating: the thud, its own note, and the latches after it
  function lock(a, id) {
    const f = NOTES[id - 1];
    tone(a, 0, f * 1.7, f * 0.8, 0.55, 0.42);
    tone(a, 0, f * 2, f * 2, 1.4, 0.09, 'triangle');
    tone(a, 0, f * 5.03, f * 5, 0.5, 0.02);
    grit(a, 0, 'lowpass', 900, 90, 0.35, 0.34);
    for (const [after, freq] of [[0.09, 3400], [0.17, 2700]]) {
      grit(a, after, 'bandpass', freq, freq * 0.7, 0.035, 0.16, 7);
      tone(a, after, freq * 0.5, freq * 0.48, 0.07, 0.025, 'square');
    }
  }
  function refuse(a) {
    tone(a, 0, 92, 88, 0.7, 0.16, 'sawtooth');
    tone(a, 0, 97.5, 93, 0.7, 0.14, 'sawtooth');
    grit(a, 0, 'bandpass', 1300, 300, 0.3, 0.3, 1.5);
    for (let k = 0; k < 5; k++) grit(a, 0.1 + k * k * 0.022, 'bandpass', 2200 - k * 240, 900, 0.04, 0.12 - k * 0.015, 5);
  }

  function events(plan) {
    const list = [
      { at: 0.35, play: (a) => { grit(a, 0, 'bandpass', 200, 1700, 1.3, 0.12, 1.4, 0.9); tone(a, 0.2, 41, 82, 1.2, 0.12, 'sawtooth', 0.8); } },
      { at: 1.85, play: (a) => { tone(a, 0, 70, 40, 0.7, 0.3); grit(a, 0, 'lowpass', 1600, 100, 0.4, 0.22); } },
    ];
    for (const e of plan) {
      // leaving its place
      list.push({ at: e.at, play: (a) => grit(a, 0, 'bandpass', 250, 1100, 0.6, 0.09, 1.2, 0.45) });
      if (!e.ok) list.push({ at: e.at + FLIGHT, play: refuse });
    }
    for (const l of landings(plan)) list.push({ at: l.at, play: (a) => lock(a, l.id) });
    const run = runsAt(plan);
    list.push({ at: run, play: (a) => {
      [196, 246.9, 293.7, 392, 587.3].forEach((f, i) => tone(a, i * 0.05, f, f * 1.001, 2.6, 0.05, 'triangle', 0.08));
      tone(a, 0, 49, 49, 2.2, 0.2);
      grit(a, 0, 'bandpass', 5200, 600, 1.1, 0.07, 2, 0.05);
    } });
    for (let k = 0; run + 0.5 + k * 0.25 < LEAVE - 0.2; k++) {
      list.push({ at: run + 0.5 + k * 0.25, play: (a) => grit(a, 0, 'bandpass', k % 2 ? 4200 : 3300, 3000, 0.018, 0.07, 9) });
    }
    list.push({ at: LEAVE - 0.4, play: (a) => { grit(a, 0, 'highpass', 900, 3000, 0.5, 0.08, 0.8, 0.3); tone(a, 0, 130, 60, 0.6, 0.12, 'triangle'); } });
    list.push({ at: LEAVE + 0.3, play: (a) => grit(a, 0, 'bandpass', 180, 900, 2.4, 0.13, 0.9, 1.2) });
    // floors set down one on another, each a little higher than the last
    for (let k = 0; k < 16; k++) {
      list.push({ at: 13.7 + k * 0.16, play: (a) => {
        const f = 62 * Math.pow(2, (k % 8) / 12);
        tone(a, 0, f * 2, f, 0.18, 0.13);
        grit(a, 0, 'lowpass', 1500, 200, 0.09, 0.08);
      } });
    }
    return list;
  }

  let cache = null;
  let key = null;
  return {
    // graph is null while the sound is off; plan is what happens to the layers.
    play(graph, u, plan) {
      const from = last;
      last = u;
      if (!graph || from === null || u <= from || u - from > 0.5) return;
      const next = plan.map((e) => `${e.id}${e.ok ? '' : 'x'}@${e.at}`).join();
      if (key !== next) { key = next; cache = events(plan); }
      for (const e of cache) if (e.at > from && e.at <= u) e.play(graph);
    },
  };
}
