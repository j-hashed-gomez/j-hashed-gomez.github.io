// A "form" is one world's matter: MATTER boxes with position, size, turn, colour and glow.
// The engine morphs one world's form into the next, so every world is built from the last.
import { rng } from './math.js';

export const MATTER = 2600;

// Motions are evaluated on the GPU from time alone (see core/matter.js).
export const MOTION = { none: 0, tape: 1, river: 2, blink: 3, laser: 4, crack: 5, windows: 6, orbit: 7, lanes: 8, pulse: 9 };

export function makeForm(origin, motion = 'none', seed = 1) {
  const pos = new Float32Array(MATTER * 3);
  const scale = new Float32Array(MATTER * 3);
  const quat = new Float32Array(MATTER * 4);
  const color = new Float32Array(MATTER * 4);
  let n = 0;
  const form = {
    pos, scale, quat, color, motion: MOTION[motion], origin: origin.slice(), rand: rng(seed),
    get count() { return n; },
    // p and s are [x,y,z] relative to the stage; c is linear [r,g,b]; turn is [ax,ay,az,angle] or yaw.
    add(p, s, c, glow = 0, turn = 0) {
      if (n >= MATTER) return;
      pos.set([p[0] + origin[0], p[1] + origin[1], p[2] + origin[2]], n * 3);
      scale.set(s, n * 3);
      if (Array.isArray(turn)) {
        const h = Math.sin(turn[3] / 2);
        quat.set([turn[0] * h, turn[1] * h, turn[2] * h, Math.cos(turn[3] / 2)], n * 4);
      } else {
        quat.set([0, Math.sin(turn / 2), 0, Math.cos(turn / 2)], n * 4);
      }
      color.set([c[0], c[1], c[2], glow], n * 4);
      n++;
    },
    // Unused instances wait, invisible, spread around the stage.
    finish() {
      const r = rng(seed + 99);
      while (n < MATTER) form.add([(r() - 0.5) * 30, (r() - 0.5) * 18, (r() - 0.5) * 40], [0, 0, 0], [0, 0, 0]);
      // A fixed shuffle: neighbours in one world scatter to different places in the next.
      const s = rng(seed * 31 + 7);
      for (let i = MATTER - 1; i > 0; i--) {
        const j = Math.floor(s() * (i + 1));
        for (const [a, w] of [[pos, 3], [scale, 3], [quat, 4], [color, 4]]) {
          for (let k = 0; k < w; k++) { const t = a[i * w + k]; a[i * w + k] = a[j * w + k]; a[j * w + k] = t; }
        }
      }
      return form;
    },
  };
  return form;
}
