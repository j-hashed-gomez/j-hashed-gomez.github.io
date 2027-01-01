// What else moves at the perimeter: other people's packets on their way to the two gates,
// one of them refused on 23 while the visitor is still choosing; and the slice the reading
// light cuts in the cube. Everything is a function of the seconds into the stage.
import { FLOOR, WALL_Z, BALANCER_Z, SOLIDIFY, OTHER, gateX } from './05-atos.plan.js';
import { clamp, lerp, smooth } from '../core/math.js';

const Y = FLOOR + 0.42;
const FROM = 13; // where they come into sight, on the visitor's side
// [port, seconds between two, how long one takes to arrive, the first one's start]
const LANES = [
  [443, 0.95, 3.4, 0.2],
  [23, 1.9, OTHER.run, OTHER.hit - OTHER.run - 1.9 * 3],
];

export function createTraffic({ tall, metal }) {
  const G = gateX(tall);

  // one small packet: a dark shell round a core of its own colour, and the light it drags
  function packet(x, z, glow, size) {
    metal.add([x, Y, z], [size, size, size], 2.2, 0, glow * 0.12);
    metal.add([x, Y, z + size * 0.52], [size * 0.46, size * 0.46, 0.02], 1, 0, glow * 0.9);
    metal.add([x, Y + size * 0.52, z], [size * 0.46, 0.02, size * 0.46], 1, 0, glow * 0.9);
    metal.add([x, FLOOR + 0.07, z + size * 2.2], [0.09, 0.02, size * 3.4], 1, 0, glow * 0.3);
  }

  // said: how much of the stranger's slip is on screen
  function draw(u, { calm, said }) {
    const fade = smooth(0.5, 1.4, u) * (1 - smooth(SOLIDIFY - 0.7, SOLIDIFY + 0.1, u));
    metal.begin(fade);
    if (fade < 0.004) return metal.done();
    for (const [port, every, run, first] of LANES) {
      const x = port === 23 ? -G : G;
      const hue = port === 23 ? -1 : 1;
      // the wire on the floor: 443's goes on through the gate, to the balancer
      const end = port === 23 ? WALL_Z + 0.9 : BALANCER_Z + 1.4;
      for (const s of [-1, 1]) metal.add([x + s * 0.34, FLOOR + 0.05, (FROM + end) / 2], [0.035, 0.02, FROM - end], 1, 0, hue * (port === 23 ? 0.34 : 0.4));
      for (let z = end + 0.8; z < FROM; z += 1.6) metal.add([x, FLOOR + 0.04, z], [0.62, 0.015, 0.03], 1, 0, hue * 0.13);
      // for less movement the stranger's packet is shown as it stands at the gate
      if (calm && port === 23 && said > 0.5) packet(x, WALL_Z + 1.5, -1, 1.2);
      if (calm) continue;
      const stop = port === 23 ? WALL_Z + 0.85 : BALANCER_Z + 1.6;
      for (let k = Math.max(0, Math.floor((u - first - run - 0.7) / every)); first + k * every <= u; k++) {
        const s = u - first - k * every;
        if (first + k * every < 0) continue;
        const other = port === 23 && Math.abs(first + k * every + run - OTHER.hit) < 0.1;
        const size = other ? 1.25 : 0.52;
        // the allowed ones run on through; a refused one flies into the gate and breaks
        const p = s / (port === 23 ? run : run * 1.45);
        if (p < 1) packet(x, lerp(FROM, stop, p), hue, size);
        else if (port === 23 && s - run < 0.6) {
          const q = s - run, life = 1 - q / 0.6;
          // the stranger's comes apart towards the lens, in large pieces
          if (other) {
            for (let i = 0; i < 16; i++) {
              const a = i * 2.39996, r = 0.5 + ((i * 7) % 5) * 0.35, near = (1 - Math.exp(-q * 4)) * (3 + ((i * 3) % 7));
              const big = (0.24 + ((i * 5) % 4) * 0.09) * life;
              metal.add([x + Math.cos(a) * r * near * 0.4, Y + 0.4 + (Math.abs(Math.sin(a)) * 1.6 + 0.4) * r * (1 - Math.exp(-q * 5)) - 3 * q * q, stop + near], [big * 1.6, big, big], 1.8, 0, -(i % 3 ? 0.9 : 0.15) * life);
            }
          }
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2, out = (other ? 2.6 : 1.7) * (1 - Math.exp(-q * 5)) * (0.6 + (i % 3) * 0.25);
            metal.add([x + Math.cos(a) * out, Y + Math.abs(Math.sin(a)) * out * 0.8, stop + 0.2 + (i % 4) * 0.2], [size * 0.3 * life, size * 0.3 * life, size * 0.3 * life], 1, 0, -0.9 * life);
          }
          metal.add([x, Y + 0.5, WALL_Z + 0.7], [2.2 * life, 0.04, 0.04], 1, 0, -0.9 * life);
        }
      }
    }
    // the rest of what arrives, for no port that is open: dropped at the wall, unanswered
    const rest = tall ? [-4.2, 4.2] : [-8.6, -6.4, 6.4, 8.6];
    rest.forEach((x, j) => {
      const end = WALL_Z + 0.75;
      metal.add([x, FLOOR + 0.05, (FROM + end) / 2], [0.03, 0.02, FROM - end], 1, 0, -0.11);
      if (calm) return;
      const every = 1.55 + (j % 2) * 0.35, run = 3.1 + (j % 3) * 0.3, first = 0.1 + j * 0.47;
      for (let k = Math.max(0, Math.floor((u - first - run - 0.4) / every)); first + k * every <= u; k++) {
        const s = u - first - k * every;
        if (s < run) packet(x, lerp(FROM, end, s / run), -0.55, 0.38);
        else if (s - run < 0.35) {
          const life = 1 - (s - run) / 0.35;
          for (let i = -2; i <= 2; i++) metal.add([x + i * 0.3 * (1.4 - life), Y - Math.abs(i) * 0.06, end], [0.14 * life, 0.14 * life, 0.05], 1, 0, -0.6 * life);
        }
      }
    });
    metal.done();
  }

  return { draw };
}

// The cut of the reading light through the cube: a collar of light round it at the height
// of the plane, and what the plane knocks off it. Added to the scene's hardware.
export function slice(metal, { cube, scale, scanY, scan, u, calm }) {
  const [x, y, z] = cube;
  const q = 1.34 * scale;
  const near = clamp(1 - Math.abs(scanY - y) / (q * 1.5));
  const k = scan * smooth(0, 0.35, near);
  if (k < 0.01) return 0;
  const r = q * 1.22;
  for (const s of [-1, 1]) {
    metal.add([x, scanY, z + s * r], [2 * r, 0.14, 0.14], 1, 0, -1.3 * k);
    metal.add([x + s * r, scanY, z], [0.14, 0.14, 2 * r], 1, 0, -1.3 * k);
    for (const t of [-1, 1]) metal.add([x + s * r, scanY, z + t * r], [0.24, 0.24, 0.24], 1, 0, 1.1 * k);
  }
  if (!calm) {
    for (let i = 0; i < 30; i++) {
      const p = (u * 1.9 + i * 0.381966) % 1;
      const side = i % 2 ? 1 : -1;
      const size = 0.15 * (1 - p) * k;
      metal.add([x + side * (r + p * 1.1), scanY + Math.sin(i * 7.3) * p * 0.7 - p * p * 0.4, z + Math.sin(i * 3.1) * r], [size * 2.2, size, size], 1, 0, i % 3 ? -0.9 * k : 0.9 * k);
    }
  }
  return k;
}
