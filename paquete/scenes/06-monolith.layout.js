// The Monolith, as numbers: the block, the cubes it is made of, where each one ends up
// and how the services they become are linked. Pure and seeded, so tests can read it.
import { rng, clamp } from '../core/math.js';

// Seconds into the stage.
export const CUE_FROM = 4.8; // the hint, after the silence
export const AUTO = 7.2; // the blow lands by itself
export const EARLIEST = 2.2; // an earlier strike waits for the block to have formed

// Seconds after the strike.
export const FIRST = 0.75; // first blow lands
export const SECOND = 2.05; // second blow lands
export const BURST = 3.2; // it gives way

// Seconds after the burst.
export const ORDER = 1.4; // the cubes start looking for their places
export const WAVE = 1.2; // from the first service to the last
export const TRAVEL = 1.7; // one cube's flight to its place
export const SETTLED = ORDER + WAVE + TRAVEL;

export const GROUND = -5.2;
export const BLOCK = { w: 40, h: 56, d: 16, front: -14 };
BLOCK.centre = [0, GROUND + BLOCK.h / 2, BLOCK.front - BLOCK.d / 2];
// where the packet strikes, on the front face
export const STRIKE = [0, 1.6, BLOCK.front];

// The block cut into cubes: large ones, and small ones around the place it is struck.
export function cubes() {
  const r = rng(6006);
  const out = [];
  const cell = 4;
  const nx = BLOCK.w / cell, ny = BLOCK.h / cell, nz = BLOCK.d / cell;
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        const c = [-BLOCK.w / 2 + (ix + 0.5) * cell, GROUND + (iy + 0.5) * cell, BLOCK.front - (iz + 0.5) * cell];
        const near = Math.hypot(c[0] - STRIKE[0], c[1] - STRIKE[1], (c[2] - STRIKE[2]) * 1.2);
        // small ones round the blow, and a scatter of them elsewhere on the face
        if (near < 10.5 + r() * 2.5 || (iz === 0 && r() < 0.07)) {
          for (let k = 0; k < 8; k++) {
            out.push({ p: [c[0] + (k & 1 ? 1 : -1), c[1] + (k & 2 ? 1 : -1), c[2] + (k & 4 ? 1 : -1)], size: 2 });
          }
        } else out.push({ p: c, size: cell });
      }
    }
  }
  return out;
}

// How each cube leaves: a velocity that dies out (it hangs in the air, it never falls) and a spin.
export function throwOf(list) {
  const r = rng(6106);
  const heart = [STRIKE[0], STRIKE[1] + 3, STRIKE[2] - 7];
  return list.map(({ p, size }) => {
    const d = [p[0] - heart[0], p[1] - heart[1], p[2] - heart[2]];
    const len = Math.hypot(...d) || 1;
    const force = (13 + 34 * Math.exp(-len / 17)) * (0.65 + r() * 0.7) * (size > 2 ? 0.78 : 1);
    const v = [
      (d[0] / len) * force * 1.15 + (r() - 0.5) * 7,
      (d[1] / len) * force * 0.8 + (r() - 0.5) * 6 + 4,
      (d[2] / len) * force * (d[2] > 0 ? 0.62 : 0.3) + (r() - 0.35) * 6,
    ];
    // nothing is thrown into the ground
    if (p[1] + v[1] / 2.2 < GROUND + 3) v[1] = (GROUND + 3 + r() * 4 - p[1]) * 2.2;
    const axis = [r() - 0.5, r() - 0.5, r() - 0.5];
    const a = Math.hypot(...axis) || 1;
    return { v, axis: axis.map((x) => x / a), spin: (1.5 + r() * 4) * (size > 2 ? 0.6 : 1), seed: r() };
  });
}

// The services: groups of replicas on a gently curved wall, wide on wide screens.
export function services(count, portrait = false) {
  const r = rng(6206);
  const cols = portrait ? 5 : 9;
  const rows = portrait ? 11 : 6;
  const gapX = portrait ? 6 : 7.4;
  const gapY = portrait ? 4.8 : 5.3;
  const base = portrait ? -2 : -0.6;
  const list = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = (col - (cols - 1) / 2) * gapX + (row % 2 ? 0.26 : -0.26) * gapX;
      const y = base + row * gapY + (r() - 0.5) * 0.7;
      const layer = (col + row * 2) % 3;
      // bent into an amphitheatre that opens towards the viewer
      const R = portrait ? 34 : 33;
      const a = x / R;
      const back = R - (layer - 1) * 9;
      list.push({ c: [Math.sin(a) * back, y, -30 + R - Math.cos(a) * back], n: 0, row, col, layer });
    }
  }
  // replicas: mostly small groups, a few big ones, adding up to exactly the cubes there are
  const shapes = [8, 12, 12, 16, 16, 20, 25];
  list.forEach((s) => { s.n = shapes[Math.floor(r() * shapes.length)]; });
  let total = list.reduce((a, s) => a + s.n, 0);
  const most = Math.max(25, Math.ceil(count / list.length) + 4);
  for (let k = 0; total !== count && k < count * list.length; k++) {
    const i = (k * 7) % list.length;
    const step = total < count ? 1 : -1;
    if (step > 0 ? list[i].n < most : list[i].n > 2) { list[i].n += step; total += step; }
  }
  return list;
}

export const NODE = 0.86;
const PITCH = 1.14;

// The shape of a group of replicas: a small solid block of them, not a flat panel.
export function shapeOf(n) {
  const wide = n > 18 ? 3 : n > 8 ? 3 : 2;
  const deep = n > 18 ? 3 : n > 6 ? 2 : 1;
  return { wide, deep, tall: Math.ceil(n / (wide * deep)) };
}

// Every place a cube can end up. Each block is turned a little, so that its side and top
// show: a solid thing in space. 'yaw' is the turn of its group.
export function slots(list) {
  const out = [];
  list.forEach((s, service) => {
    const { wide, deep, tall } = shapeOf(s.n);
    // turned towards the middle, plus the same quarter for all, so three faces are seen
    s.yaw = -Math.atan(s.c[0] / 46) + 0.5;
    const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
    for (let k = 0; k < s.n; k++) {
      const col = k % wide, layer = Math.floor(k / wide) % deep, row = Math.floor(k / (wide * deep));
      const x = (col - (wide - 1) / 2) * PITCH, z = ((deep - 1) / 2 - layer) * PITCH;
      out.push({ p: [s.c[0] + x * cos + z * sin, s.c[1] + (row - (tall - 1) / 2) * PITCH, s.c[2] - x * sin + z * cos], service, yaw: s.yaw });
    }
  });
  return out;
}

// Which cube takes which slot: matched by direction from the middle, so paths do not cross much.
export function assign(list, places) {
  const mid = [0, 12];
  const key = (p) => {
    const a = Math.atan2(p[1] - mid[1], p[0] - mid[0]);
    return Math.floor((a + Math.PI) / (Math.PI * 2) * 28) * 1000 + Math.hypot(p[0] - mid[0], p[1] - mid[1]);
  };
  const byKey = (items) => items.map((it, i) => [key(it.p), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[1]);
  const from = byKey(list), to = byKey(places);
  const out = new Array(list.length);
  from.forEach((piece, k) => { out[piece] = places[to[k]]; });
  return out;
}

// The links: a tree that grows from the gateway nearest the packet, plus a few shortcuts.
export function links(list) {
  const r = rng(6306);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 0.6);
  const door = [0, list.reduce((m, s) => Math.min(m, s.c[1]), Infinity), -24];
  let gate = 0;
  list.forEach((s, i) => { if (dist(s.c, door) < dist(list[gate].c, door)) gate = i; });
  const far = list.map((s) => dist(s.c, list[gate].c));
  const order = list.map((_, i) => i).sort((a, b) => far[a] - far[b] || a - b);
  const depth = new Array(list.length).fill(0);
  const branch = new Array(list.length).fill(0);
  const out = [];
  let branches = 0;
  for (let k = 1; k < order.length; k++) {
    const i = order[k];
    const inner = order.slice(0, k).sort((a, b) => dist(list[a].c, list[i].c) - dist(list[b].c, list[i].c) || a - b);
    const parent = inner[0];
    depth[i] = depth[parent] + 1;
    branch[i] = parent === gate ? ++branches : branch[parent];
    out.push({ a: parent, b: i, tree: true });
    if (inner[1] !== undefined && dist(list[inner[1]].c, list[i].c) < 9 && r() < 0.3) out.push({ a: inner[1], b: i, tree: false });
  }
  const longest = Math.max(...far);
  list.forEach((s, i) => {
    s.depth = depth[i];
    s.phase = (branch[i] * 0.381966) % 1;
    s.delay = clamp(far[i] / longest) * WAVE;
  });
  return { gate, links: out };
}
