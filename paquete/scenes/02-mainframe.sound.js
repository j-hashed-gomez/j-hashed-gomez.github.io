// The night shift, all synthesised: the fans and the reels, a tick for every byte the head
// writes, keys, relays, a chain printer and, at the end, panels coming off their hinges.
// Events fire as the scene's clock passes them; only the reel motors are a standing voice.
import { BYTE_TIMES, CHOICE_FROM, OWN, THUD, schedule, startOf, spin } from './02-mainframe.plan.js';

export function createSound() {
  let last = null;
  let owner = null;
  let noise = null;
  let motor = null;

  function setup({ ctx }) {
    if (owner === ctx) return;
    owner = ctx;
    motor = null;
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 2006;
    for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 2147483647) * 2 - 1; }
  }

  function envelope(g, at, attack, peak, length) {
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0006, at + length);
  }
  function tone({ ctx, out }, after, freq, end, length, peak, type = 'sine', attack = 0.005) {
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
  function grit({ ctx, out }, after, type, freq, end, length, peak, q = 1, attack = 0.002) {
    const at = ctx.currentTime + after;
    const src = ctx.createBufferSource();
    src.buffer = noise;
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

  // a relay closing: a click and the small body of the thing it is bolted to
  const relay = (a, after = 0, peak = 0.16) => {
    grit(a, after, 'bandpass', 2300, 1500, 0.035, peak, 4);
    tone(a, after + 0.004, 190, 90, 0.09, peak * 0.7, 'triangle');
  };
  // a reel motor taking up: the clunk of the brake, the whine climbing, the loop slapping
  const spinUp = (a, weight = 1) => {
    relay(a, 0, 0.14 * weight);
    tone(a, 0.02, 45, 128, 0.9, 0.08 * weight, 'sawtooth', 0.35);
    grit(a, 0.02, 'bandpass', 250, 900, 1.0, 0.07 * weight, 2, 0.4);
    grit(a, 0.24, 'lowpass', 700, 130, 0.16, 0.14 * weight);
  };
  // the printer: one burst of hammers, line by line
  const printer = (a) => {
    for (let row = 0; row < 7; row++) {
      for (let k = 0; k < 9; k++) grit(a, row * 0.13 + k * 0.009, 'highpass', 3200 + (k % 3) * 500, 2600, 0.014, 0.035, 0.8, 0.001);
      tone(a, row * 0.13 + 0.09, 120, 70, 0.05, 0.05, 'square');
    }
  };

  function hum(a, level) {
    if (!motor || motor.ctx !== a.ctx) {
      const { ctx, out } = a;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      filter.connect(gain).connect(out);
      const voices = [232.6, 348.8, 116.3].map((f, i) => {
        const o = ctx.createOscillator();
        o.type = i ? 'triangle' : 'sawtooth';
        o.frequency.value = f;
        o.connect(filter);
        o.start();
        return o;
      });
      motor = { ctx, gain, voices };
    }
    motor.gain.gain.setTargetAtTime(level, a.ctx.currentTime, 0.12);
  }

  return {
    // graph is null while the sound is off
    play(graph, u, choice, at, mix) {
      if (!graph) { motor?.gain.gain.setTargetAtTime(0, motor.ctx.currentTime, 0.05); last = null; return; }
      setup(graph);
      const before = last;
      last = u;
      // the working reels, under everything: louder as yours runs
      const own = choice === null ? [] : schedule(choice, at).filter((j) => j.name === OWN && j.from !== Infinity).map((j) => [j.from, j.to, 8.5]);
      const level = 0.018 + Math.min(1, Math.abs(spin(own, u).speed) / 8.5) * 0.07;
      hum(graph, u > -1 && u < 17 ? level * (1 - Math.min(1, mix * 1.4)) : 0);
      // a jump in time makes no noise
      if (before === null || u < before || u - before > 0.4) return;
      const passed = (t) => before < t && u >= t;
      let ticks = 0;
      BYTE_TIMES.forEach((t) => {
        if (!passed(t) || ticks++) return;
        grit(graph, 0, 'bandpass', 3400, 2400, 0.02, 0.07, 5);
        tone(graph, 0, 1320, 1180, 0.03, 0.018, 'square');
      });
      if (passed(1.0)) spinUp(graph, 0.7);
      if (passed(CHOICE_FROM)) { tone(graph, 0, 880, 880, 0.09, 0.05, 'square'); tone(graph, 0.13, 880, 880, 0.09, 0.05, 'square'); }
      if (choice !== null) {
        const runs = schedule(choice, at);
        for (const j of runs) if (Number.isFinite(j.from) && j.name !== OWN && passed(j.from)) spinUp(graph, 0.45);
        const start = startOf(choice, at);
        // the cartridge: a slide, then home with a thud
        if (passed(start - 0.1)) grit(graph, 0, 'bandpass', 1400, 2600, 0.45, 0.05, 2, 0.2);
        if (passed(start + THUD)) { relay(graph, 0, 0.22); tone(graph, 0.01, 110, 48, 0.3, 0.22, 'sine'); }
        if (passed(start)) {
          spinUp(graph, 1.3);
          tone(graph, 0, 62, 31, 1.6, 0.3, 'sine', 0.01);
          printer(graph);
        }
        // while you wait, the clock is heard
        const chosen = Math.max(at, CHOICE_FROM);
        for (let t = chosen + 0.4; t < start - 0.2; t += 0.4) if (passed(t)) grit(graph, 0, 'bandpass', 5200, 5000, 0.012, 0.03, 8);
      }
      // the panels leave their hinges and take to the air
      for (let k = 0; k < 14; k++) {
        if (passed(13.45 + k * 0.17)) {
          relay(graph, 0, 0.07);
          grit(graph, 0.03, 'bandpass', 900 + (k % 5) * 420, 2600, 0.26, 0.05, 1.2, 0.05);
        }
      }
    },
    // the visitor's key
    key(graph) {
      if (!graph) return;
      setup(graph);
      grit(graph, 0, 'bandpass', 1800, 900, 0.05, 0.2, 2);
      relay(graph, 0.07, 0.14);
    },
    dispose() {
      if (motor) {
        for (const v of motor.voices) v.stop();
        motor.gain.disconnect?.();
      }
      motor = noise = owner = null;
      last = null;
    },
  };
}
