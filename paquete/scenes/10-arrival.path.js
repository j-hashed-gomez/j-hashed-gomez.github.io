// Stage 10, layout: where the line of the whole journey runs, and the knots the visitor
// tied in it. Pure functions; coordinates are relative to where the packet rests.
import * as model from '../core/packet.js';
import { clamp } from '../core/math.js';

export const GROUND = -2.6;
export const ROAD = GROUND + 0.55; // height of the thread

// [s, x, z]: s is the stage (0..9) that happened there. The head (s 9) is the packet.
// Wide screens read it like a text, in three rows that end at the head.
const WIDE = [[0, -132, -152], [1, -82, -162], [2, -30, -150], [3, 22, -158], [3.5, 50, -122], [4, 26, -84], [5, -28, -76],
  [6, -82, -86], [6.5, -120, -50], [7, -98, -10], [8, -49, -2], [9, 0, 0]];
// Tall screens: one winding road from the horizon down to the packet.
const TALL = [[0, -17, -236], [1, 19, -212], [2, -19, -186], [3, 19, -160], [4, -19, -134], [5, 19, -108],
  [6, -19, -82], [7, 19, -55], [8, -17, -26], [9, 0, 0]];
// The line does not stop at the last stop.
const BEYOND = { wide: [[9.5, 26, 5], [10, 52, 16], [10.6, 78, 34]], tall: [[9.5, 7, 16], [10, -2, 32], [10.6, 6, 56]] };

export function controls(tall) {
  return [...(tall ? TALL : WIDE), ...BEYOND[tall ? 'tall' : 'wide']];
}

// Catmull-Rom over control points that carry their own s.
export function baseAt(s, tall) {
  const pts = controls(tall);
  const n = pts.length - 1;
  const c = clamp(s, pts[0][0], pts[n][0]);
  let i = 0;
  while (i < n - 1 && c > pts[i + 1][0]) i++;
  const k = (c - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
  const p = (j) => pts[clamp(j, 0, n)];
  const [a, b, d, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const [x, z] = [1, 2].map((m) => 0.5 * (2 * b[m] + (d[m] - a[m]) * k + (2 * a[m] - 5 * b[m] + 4 * d[m] - e[m]) * k * k +
    (3 * b[m] - a[m] - 3 * d[m] + e[m]) * k * k * k));
  return [x, ROAD, z];
}

// The frame at s: along the road (u), and across it towards the viewer's side (v).
export function frameAt(s, tall) {
  const a = baseAt(s - 0.06, tall), b = baseAt(s + 0.06, tall), p = baseAt(s, tall);
  let ux = b[0] - a[0], uz = b[2] - a[2];
  const len = Math.hypot(ux, uz) || 1;
  ux /= len; uz /= len;
  let vx = -uz, vz = ux;
  if (vz < 0 || (Math.abs(vz) < 0.15 && vx < 0)) { vx = -vx; vz = -vz; }
  return { p, u: [ux, 0, uz], v: [vx, 0, vz] };
}

// What the visitor did, as the packet model tells it. Only what really put an extra frame
// on the wire (or made one wait) ties a knot.
export function knotsOf(history = {}) {
  const value = {};
  for (const [key, d] of Object.entries(history)) value[key.replace(/\d+$/, '')] = d.value;
  const carried = model.TRUNK_VLANS ?? [10, 20];
  const loads = model.tapeLoads ?? ((v) => (v >= 42 && v <= 78 ? 1 : 2));
  const knots = [];
  const add = (era, id) => knots.push({ era, id, s: era + 0.43 });
  if (value.volume !== undefined && loads(value.volume) > 1) add(0, 'tape');
  if (value.prio === 3) add(1, 'wait');
  add(2, 'greylist'); // the first delivery is always refused with a 451
  if (value.vlan !== undefined && value.vlan !== null && !carried.includes(value.vlan)) add(3, 'vlan');
  if (value.dport === 23) add(4, 'port');
  if (value.place !== undefined) {
    let placed = 0, wrong = 0;
    for (const d of String(value.place)) { if (Number(d) === placed + 1) placed++; else wrong++; }
    if (wrong) add(6, 'build');
  }
  if (value.replica === 1) add(7, 'replica');
  if (value.share !== undefined && value.share !== 6) add(8, 'queue');
  return knots.map((k) => ({ ...k, value }));
}

export const KNOT_TEXT = {
  tape: () => ({ es: 'R Tape loading error', en: 'R Tape loading error' }),
  wait: () => ({ es: 'prioridad baja · en cola', en: 'low priority · queued' }),
  greylist: () => ({ es: '451 · reintento', en: '451 · retry' }),
  vlan: (v) => ({ es: `VLAN ${v.vlan} descartada`, en: `VLAN ${v.vlan} dropped` }),
  port: () => ({ es: 'puerto 23 · RST', en: 'port 23 · RST' }),
  build: () => ({ es: 'build fallido', en: 'build failed' }),
  replica: () => ({ es: 'réplica caída · reintento', en: 'replica down · retry' }),
  queue: () => ({ es: 'un destino saturado', en: 'one destination flooded' }),
};

export const LOOP = 4.6; // radius of a knot

// The thread: samples [x, y, z, s] from 1986 to past the head, with a standing loop
// wherever there is a knot.
export function thread(tall, knots = [], steps = 44) {
  const out = [];
  const end = controls(tall).at(-1)[0];
  const count = Math.round(end * steps);
  const pending = knots.slice().sort((a, b) => a.s - b.s);
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * end;
    while (pending.length && pending[0].s <= s) {
      const knot = pending.shift();
      const f = frameAt(knot.s, tall);
      for (let k = 1; k < 64; k++) {
        const a = (k / 64) * Math.PI * 2;
        const along = Math.sin(a) * LOOP, up = (1 - Math.cos(a)) * LOOP, side = Math.sin(a / 2) * 1.6;
        out.push([f.p[0] + f.u[0] * along + f.v[0] * side, ROAD + up, f.p[2] + f.u[2] * along + f.v[2] * side, knot.s + k * 1e-4]);
      }
    }
    out.push([...baseAt(s, tall), Math.max(s, out.length ? out[out.length - 1][3] : 0)]);
  }
  return out;
}
