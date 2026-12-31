// The perimeter as the shared matter sees it: the emitters, the rails and the thin cores of
// the beams, where 05-atos.art.js stands its own. It is what arrives from stage 4 (whose
// departure reads this form) and what the beams are lit along.
import { FLOOR, WALL_Z, gateX, gateHalf, outerBeams, INNER, innerRod } from './05-atos.plan.js';

const rgb = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));
export const TOP = 6.6;

export function perimeter(f) {
  const tall = typeof innerWidth === 'number' && innerHeight > innerWidth;
  const metal = rgb('1a1c28'), core = rgb('9a0e22');
  const rod = (x, z, from, to, parts, width) => {
    const len = (to - from) / parts;
    for (let k = 0; k < parts; k++) f.add([x, from + (k + 0.5) * len, z], [width, len, width], core, 0.45);
  };
  for (const x of outerBeams(tall)) {
    f.add([x, FLOOR + 0.3, WALL_Z], [0.5, 0.6, 0.7], metal, 0);
    f.add([x, TOP + 0.16, WALL_Z], [0.42, 0.32, 0.55], metal, 0);
    rod(x, WALL_Z, FLOOR + 0.66, TOP, 6, 0.045);
  }
  for (let x = -18; x <= 18; x += 2.4) f.add([x, TOP + 0.55, WALL_Z], [2.34, 0.46, 0.8], metal, 0);
  for (const sign of [-1, 1]) {
    for (const s of [-1, 1]) f.add([sign * gateX(tall) + s * (gateHalf(tall) + 0.2), -1.4, WALL_Z], [0.4, 6.3, 1.0], metal, 0);
  }
  for (let rank = 0; rank < INNER.ranks; rank++) {
    for (let col = 0; col < INNER.cols; col++) {
      const [x, z] = innerRod(col, rank);
      rod(x, z, FLOOR + 0.4, FLOOR + INNER.height, 8, 0.06);
    }
  }
}
