// The sound of the aisle, all synthesised: the wall of fans, and then what the choice
// does: relay, four small steps and the clamp of the tag, a tick for every link light,
// or nothing at all when the frame is dropped. Events fire as the scene's clock passes them.
import { CLAMP, TIMES } from './04-ambar.plan.js';

export function createSound() {
  let last = null;
  let owner = null;
  let noise = null;
  let fans = null;

  function hiss(ctx) {
    if (owner === ctx) return noise;
    owner = ctx;
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 4011;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
    return noise;
  }

  // the fans: moving air and the blades' tone, alive only while frames keep coming
  function wall({ ctx, out }) {
    if (fans?.ctx === ctx) return fans;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(out);
    const air = ctx.createBufferSource();
    air.buffer = hiss(ctx);
    air.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 900;
    air.connect(low).connect(gain);
    air.start();
    const blades = [174, 176.3, 233].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.07;
      o.connect(g).connect(gain);
      o.start();
      return o;
    });
    fans = { gain, sources: [air, ...blades], ctx };
    return fans;
  }
  function hum(graph, level) {
    const { gain } = wall(graph);
    const now = graph.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(level, now, 0.12);
    // if no further frame comes, it dies away by itself
    gain.gain.setTargetAtTime(0, now + 0.35, 0.2);
  }

  function envelope(g, at, attack, peak, length) {
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, at + length);
  }
  function tone({ ctx, out }, after, freq, end, length, peak, type = 'sine', attack = 0.004) {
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
  function grit({ ctx, out }, after, type, freq, end, length, peak, q = 0.7, attack = 0.002) {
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

  const relay = (a, after = 0) => {
    grit(a, after, 'bandpass', 2400, 1800, 0.03, 0.22, 5);
    tone(a, after + 0.012, 190, 120, 0.06, 0.12, 'square');
  };
  // the tag going on: four small steps down, then a mechanical clamp with weight
  function tag(a) {
    for (let i = 0; i < 4; i++) tone(a, i * 0.07, 1250 - i * 90, 900 - i * 70, 0.07, 0.05, 'triangle');
    const at = 0.5;
    grit(a, at, 'bandpass', 3400, 1400, 0.05, 0.4, 3);
    grit(a, at + 0.035, 'bandpass', 1700, 900, 0.05, 0.25, 4);
    tone(a, at, 110, 46, 0.5, 0.45);
    tone(a, at, 620, 590, 0.35, 0.05, 'triangle');
    tone(a, at + 0.004, 1490, 1460, 0.22, 0.025);
  }
  // one tick per link light as the change runs away down the aisle
  function sweep(a) {
    for (let i = 0; i < 46; i++) {
      const after = 1.2 * Math.pow(i / 46, 1.15);
      const far = 1 - i / 60;
      tone(a, after, 2100 + ((i * 0.618) % 1) * 1300, 1900, 0.025, 0.05 * far, 'square');
    }
    [130.8, 196, 261.6, 392].forEach((f, i) => tone(a, 0.15 + i * 0.05, f, f * 1.003, 2.2, 0.03, 'sine', 0.5));
  }
  function run(a) {
    grit(a, 0, 'bandpass', 500, 5200, 0.7, 0.16, 1.4, 0.2);
    tone(a, 0, 180, 720, 0.6, 0.05, 'sawtooth', 0.15);
  }
  // refused: no alarm. A dull stop, and then the timer counting in the quiet
  function drop(a, wait) {
    tone(a, 0, 95, 50, 0.25, 0.22);
    for (let t = 0.3; t < wait - 0.1; t += 0.28) grit(a, t, 'bandpass', 4200, 4000, 0.012, 0.07, 9);
  }
  // the racks coming apart: rails sliding, then the wires drawing tight
  function unrack(a) {
    for (let i = 0; i < 12; i++) grit(a, i * 0.09 + (i % 3) * 0.03, 'bandpass', 900 + i * 70, 420, 0.3, 0.075, 2.2, 0.05);
    [98, 147, 220].forEach((f, i) => tone(a, 1.0 + i * 0.3, f, f * 3, 2.6, 0.035, 'sawtooth', 1.2));
    tone(a, 3.9, 62, 40, 1.2, 0.3);
  }

  function events(plan, dur) {
    const list = [{ at: dur - 3.4, play: unrack }];
    if (!plan) return list;
    const at = plan.at;
    const T = plan.times;
    list.push({ at: at + 0.001, play: (a) => relay(a) }, { at: at + CLAMP - 0.5, play: tag },
      { at: at + T.wave, play: sweep }, { at: at + T.exit, play: run });
    if (plan.dropped) {
      const W = TIMES.wrong;
      list.push({ at: at + W.drop, play: (a) => drop(a, W.resend - W.drop) },
        { at: at + W.resend, play: (a) => { run(a); relay(a, 0.35); } }, { at: at + W.clamp - 0.5, play: tag });
    }
    return list;
  }

  let cache = null;
  let key = null;
  return {
    // graph is null while the sound is off.
    play(graph, u, plan, dur) {
      const from = last;
      last = u;
      if (!graph) return;
      // the fans step back while nothing answers
      const quiet = plan?.dropped ? Math.min(1, Math.max(0, Math.min(u - plan.at - plan.times.offer, plan.at + plan.times.resend - u) * 3)) : 0;
      hum(graph, 0.055 * Math.min(1, Math.max(0, (u + 0.5) / 2)) * (1 - 0.75 * quiet) * Math.min(1, Math.max(0, (dur - 1 - u) / 2)));
      if (from === null || u <= from || u - from > 0.5) return;
      const id = plan ? `${plan.at}:${plan.chosen}` : '';
      if (key !== id) { key = id; cache = events(plan, dur); }
      for (const e of cache) if (e.at > from && e.at <= u) e.play(graph);
    },
    dispose() {
      if (!fans) return;
      for (const s of fans.sources) s.stop();
      fans.gain.disconnect();
      fans = null;
    },
  };
}
