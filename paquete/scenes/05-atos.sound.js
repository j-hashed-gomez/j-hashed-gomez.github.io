// The sound of the perimeter: the beams coming on, a scan that rises and stops dead, the
// verdict, the seal and the balancer, and the walls turning to stone.
import { IGNITE, OPEN, READ_FROM, READ_TO, FOLD, CUE_FROM, SOLIDIFY, OTHER } from './05-atos.plan.js';

export function createSound() {
  let last = null;
  let noise = null;
  let out = null;
  let bus = null;
  let ctx = null;

  function setup(graph) {
    ctx = graph.ctx;
    out = graph.out;
    bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let seed = 1605;
    for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; }
  }

  const envelope = (t, attack, length, gain) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    g.connect(bus);
    return g;
  };
  function tone(freq, { at = 0, length = 0.4, gain = 0.05, type = 'sine', to = freq, attack = 0.01 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    o.connect(envelope(t, attack, length, gain));
    o.start(t);
    o.stop(t + length + 0.05);
  }
  function hiss(freq, { at = 0, length = 0.3, gain = 0.06, q = 1.2, to = freq, attack = 0.005 } = {}) {
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    s.connect(f).connect(envelope(t, attack, length, gain));
    s.start(t);
    s.stop(t + length + 0.05);
  }

  // [seconds into the stage, what happens]
  const fixed = [
    // the beams come on outwards from the middle
    ...[0, 1, 2, 3, 4, 5].map((k) => [IGNITE + k * 0.22, () => {
      tone(1660 - k * 90, { length: 0.5, gain: 0.022, type: 'sawtooth', to: 1500 - k * 90 });
      hiss(5200, { length: 0.18, gain: 0.03, q: 3 });
    }]),
    [OPEN, () => { hiss(900, { length: 0.9, gain: 0.05, to: 3200, attack: 0.3 }); [392, 523, 587, 784].forEach((f, i) => tone(f, { at: i * 0.13, length: 0.5, gain: 0.02, type: 'triangle' })); }],
    // the scan: one rising note that stops dead
    [READ_FROM, () => {
      const length = READ_TO - READ_FROM;
      tone(220, { length, gain: 0.035, type: 'sawtooth', to: 880, attack: length * 0.85 });
      tone(221.7, { length, gain: 0.03, type: 'sine', to: 887, attack: length * 0.8 });
      for (let i = 0; i < 16; i++) hiss(2600 + i * 180, { at: i * length / 16, length: 0.05, gain: 0.035, q: 6 });
    }],
    [FOLD, () => hiss(2400, { length: 0.45, gain: 0.05, to: 500 })],
    [CUE_FROM, () => { tone(660, { length: 0.5, gain: 0.04 }); tone(990, { at: 0.12, length: 0.6, gain: 0.03 }); }],
    // the beams shorten into stone and go
    [SOLIDIFY, () => {
      tone(520, { length: 1.1, gain: 0.04, type: 'sawtooth', to: 60 });
      hiss(1800, { length: 1.6, gain: 0.06, to: 160, attack: 0.4 });
    }],
    [SOLIDIFY + 0.9, () => tone(64, { length: 1.4, gain: 0.16, to: 32 })],
  ];

  function choice(plan) {
    const T = plan.times;
    const list = [[0, () => { tone(880, { length: 0.14, gain: 0.05, type: 'square' }); }]];
    const through = (start) => {
      // the seal closes, the gate lets it by, the balancer grips it and breaks it
      list.push([start, () => { tone(150, { length: 0.28, gain: 0.1, to: 80 }); hiss(3400, { length: 0.08, gain: 0.08, q: 4 }); }]);
      list.push([plan.refused ? T.go2 : T.go, () => hiss(300, { length: 0.9, gain: 0.09, to: 2200, attack: 0.35 })]);
      list.push([T.clamp, () => { tone(110, { length: 0.3, gain: 0.14, to: 55 }); hiss(1500, { length: 0.1, gain: 0.1, q: 2 }); }]);
      list.push([T.open, () => { hiss(5200, { length: 0.5, gain: 0.06, to: 1600 }); tone(90, { length: 0.6, gain: 0.12, to: 40 }); }]);
      list.push([T.clear, () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.09, length: 0.9, gain: 0.04, type: 'triangle' }))]);
    };
    if (plan.refused) {
      list.push([T.go, () => hiss(400, { length: 0.8, gain: 0.08, to: 2600, attack: 0.5 })]);
      list.push([T.wall, () => { tone(70, { length: 0.9, gain: 0.3, to: 28 }); hiss(700, { length: 0.16, gain: 0.16, q: 0.8 }); }]);
      list.push([T.back, () => { tone(196, { length: 0.3, gain: 0.07, type: 'square' }); tone(147, { at: 0.18, length: 0.45, gain: 0.07, type: 'square' }); }]);
      list.push([T.resend, () => { [0, 0.08, 0.16].forEach((at) => tone(1320, { at, length: 0.06, gain: 0.035, type: 'square' })); }]);
      through(T.go2);
    } else through(T.fold);
    return list.map(([s, run]) => [plan.at + s, run]);
  }

  return {
    play(graph, u, plan) {
      if (!graph) { last = null; return; }
      if (ctx !== graph.ctx) setup(graph);
      // only what has just been passed: a jump makes no noise
      if (last !== null && u > last && u - last < 0.6) {
        // someone else is refused on 23, unless the visitor has already chosen
        const other = plan && plan.at <= OTHER.hit ? [] : [[OTHER.hit, () => { tone(82, { length: 0.4, gain: 0.07, to: 40 }); hiss(900, { length: 0.09, gain: 0.05, q: 1 }); }]];
        for (const [at, run] of [...fixed, ...other, ...(plan ? choice(plan) : [])]) if (at > last && at <= u) run();
      }
      last = u;
    },
    dispose() {
      bus?.disconnect();
      bus = noise = ctx = null;
    },
  };
}
