// The Monolith, as numbers: the block, the cubes it is made of, where each one ends up
// and how the services they become are linked. Pure and seeded, so tests can read it.
import { rng, clamp } from '../core/math.js';

// Seconds into the stage.
export const CUE_FROM = 4.8; // the hint, after the silence
export const AUTO = 6.6; // the blow lands by itself
export const EARLIEST = 2.2; // an earlier strike waits for the block to have formed

// Seconds after the strike.
export const FIRST = 0.75; // first blow lands
export const SECOND = 2.05; // second blow lands
export const BURST = 3.2; // it gives way

// Seconds after the burst.
export const ORDER = 1.35; // the cloud hangs for a breath, then the first wave takes off
export const WAVES = 5; // the services leave in turns, those that lead first
export const WAVE = 0.55; // between one wave and the next
export const STAGGER = 0.15; // and between the replicas of a service
export const TRAVEL = 0.95; // one cube's flight to its place
export const BEAT = ORDER + (WAVES - 1) * WAVE + STAGGER + TRAVEL + 0.2; // then everything lights at once
export const SETTLED = ORDER + (WAVES - 1) * WAVE + STAGGER + TRAVEL;

// how big the replicas of a service are drawn: the gateway, the hubs, the rest
export const TIERS = [1.7, 1.38, 0.94];

export const GROUND = -5.2;
export const BLOCK = { w: 40, h: 56, d: 16, front: -14 };
BLOCK.centre = [0, GROUND + BLOCK.h / 2, BLOCK.front - BLOCK.d / 2];
// where the packet strikes, on the front face
export const STRIKE = [0, 1.6, BLOCK.front];

// Stone does not break into squares: every corner inside the face is pushed off its place,
// the same way for all the pieces that share it. They square up as they take their places.
export const SKEW = 0.62;
export function skew(x, y) {
  const inside = clamp((BLOCK.w / 2 - Math.abs(x)) / 1.5) * clamp((y - GROUND) / 1.5) * clamp((GROUND + BLOCK.h - y) / 1.5);
  return [Math.sin(x * 1.37 + y * 2.11 + 0.5) * SKEW * inside, Math.sin(x * 2.71 - y * 1.13 + 2.0) * SKEW * inside];
}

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
export const PITCH = 1.14;

// The shape of a group of replicas: a small solid block of them, not a flat panel.
export function shapeOf(n) {
  const wide = n > 8 ? 3 : 2;
  const deep = n > 18 ? 3 : n > 6 ? 2 : 1;
  return { wide, deep, tall: Math.ceil(n / (wide * deep)) };
}

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 0.6);

// The system has a shape: a gateway in front of everything, a few hubs behind it, and the
// rest hanging from them. Sets each service's parent, depth, tier, wave and delay.
export function links(list) {
  const r = rng(6306);
  const low = list.reduce((m, s) => Math.min(m, s.c[1]), Infinity);
  const high = list.reduce((m, s) => Math.max(m, s.c[1]), -Infinity);
  const door = [0, low, -24];
  let gate = 0;
  list.forEach((s, i) => { if (gap(s.c, door) < gap(list[gate].c, door)) gate = i; });
  // the hubs: as far from one another as they can be, across the middle of the wall
  const reach = list.reduce((m, s) => Math.max(m, Math.abs(s.c[0])), 0);
  const inner = list.map((_, i) => i).filter((i) => i !== gate && Math.abs(list[i].c[0]) < reach * 0.8
    && list[i].c[1] > low + (high - low) * 0.2 && list[i].c[1] < low + (high - low) * 0.75);
  const hubs = [];
  while (hubs.length < 5 && inner.length > hubs.length) {
    const from = [gate, ...hubs];
    const spread = (i) => Math.min(...from.map((j) => gap(list[i].c, list[j].c)));
    hubs.push(inner.filter((i) => !hubs.includes(i)).reduce((best, i) => (spread(i) > spread(best) ? i : best), inner.find((i) => !hubs.includes(i))));
  }
  list.forEach((s, i) => {
    s.parent = null;
    s.depth = 0;
    s.tier = i === gate ? 0 : hubs.includes(i) ? 1 : 2;
  });
  const out = [];
  for (const h of hubs) { list[h].parent = gate; list[h].depth = 1; out.push({ a: gate, b: h, kind: 'trunk' }); }
  const joined = [gate, ...hubs];
  const near = (i) => Math.min(...hubs.map((h) => gap(list[i].c, list[h].c)));
  const rest = list.map((_, i) => i).filter((i) => !joined.includes(i)).sort((a, b) => near(a) - near(b) || a - b);
  for (const i of rest) {
    const cost = (j) => gap(list[i].c, list[j].c) + list[j].depth * 4 + (j === gate ? 6 : 0);
    const parent = joined.reduce((best, j) => (cost(j) < cost(best) ? j : best));
    const second = joined.filter((j) => j !== parent).reduce((best, j) => (gap(list[i].c, list[j].c) < gap(list[i].c, list[best].c) ? j : best), gate);
    list[i].parent = parent;
    list[i].depth = list[parent].depth + 1;
    out.push({ a: parent, b: i, kind: 'tree' });
    if (second !== parent && gap(list[second].c, list[i].c) < 9 && r() < 0.22) out.push({ a: second, b: i, kind: 'extra' });
    joined.push(i);
  }
  // those that lead take their places first, then outwards
  const rank = list.map((_, i) => i).sort((a, b) => list[a].tier - list[b].tier || gap(list[a].c, list[gate].c) - gap(list[b].c, list[gate].c) || a - b);
  rank.forEach((i, k) => {
    list[i].wave = Math.floor((k * WAVES) / list.length);
    list[i].delay = list[i].wave * WAVE;
  });
  // the gateway stands forward of the wall
  list[gate].c = [list[gate].c[0], list[gate].c[1] - 0.6, list[gate].c[2] + 7];
  return { gate, hubs, links: out };
}

// Where replica k of a service sits: column, layer and row of its little block.
function seat(s, k, cos, sin, size) {
  const { wide, deep, tall } = shapeOf(s.n);
  const col = k % wide, layer = Math.floor(k / wide) % deep, row = Math.floor(k / (wide * deep));
  const x = (col - (wide - 1) / 2) * PITCH * size, z = ((deep - 1) / 2 - layer) * PITCH * size;
  return [s.c[0] + x * cos + z * sin, s.c[1] + (row - (tall - 1) / 2) * PITCH * size, s.c[2] - x * sin + z * cos];
}

// Every place a cube can end up. Each block is turned a little, so that its side and top
// show: a solid thing in space. 'yaw' is the turn of its group.
export function slots(list) {
  const out = [];
  list.forEach((s, service) => {
    const size = TIERS[s.tier ?? 2];
    // turned towards the middle, plus the same quarter for all, so three faces are seen
    s.yaw = -Math.atan(s.c[0] / 46) + 0.5;
    const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
    for (let k = 0; k < s.n; k++) out.push({ p: seat(s, k, cos, sin, size), service, yaw: s.yaw });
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

// The links close one at a time, each once both of its ends are there. Seconds after the burst.
export function snaps(list, edges) {
  const there = (i) => ORDER + list[i].delay + STAGGER * 0.6 + TRAVEL;
  const order = edges.map((e, i) => [Math.max(there(e.a), there(e.b)), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const at = new Array(edges.length);
  let last = 0;
  for (const [ready, i] of order) { last = Math.max(ready, last + 0.045); at[i] = last; }
  return at;
}

// ---------- while it runs ----------
export const ASK = SETTLED + 0.4; // the first request leaves the packet
export const EVERY = 0.32; // and then one after another
export const LEG = 1.15; // there, and the same again back
// one service is asked so much that it grows: twice, so that an early strike is not left still
export const SCALES = [SETTLED + 1.4, SETTLED + 5.2];

// The hubs that grow: the two nearest the middle of the view.
export function scaled(list, hubs) {
  return [...hubs].sort((a, b) => Math.hypot(list[a].c[0] - 3, list[a].c[1] - 12) - Math.hypot(list[b].c[0] - 3, list[b].c[1] - 12) || a - b).slice(0, 2);
}

// The new replicas of a growing service: a column more on either side, one after another.
export function replicas(list, hubs) {
  const out = [];
  scaled(list, hubs).forEach((service, which) => {
    const s = list[service];
    const size = TIERS[s.tier];
    const { wide, deep, tall } = shapeOf(s.n);
    const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
    let k = 0;
    for (let row = 0; row < tall; row++) {
      for (let layer = 0; layer < deep; layer++) {
        for (const side of [1, -1]) {
          if (k >= 14) break;
          const x = side * ((wide + 1) / 2) * PITCH * size * 1.04, z = ((deep - 1) / 2 - layer) * PITCH * size;
          out.push({ p: [s.c[0] + x * cos + z * sin, s.c[1] + (row - (tall - 1) / 2) * PITCH * size, s.c[2] - x * sin + z * cos],
            from: s.c, service, yaw: s.yaw, at: SCALES[which] + k * 0.11 });
          k++;
        }
      }
    }
  });
  return out;
}

// Which service request k goes to. Some crowd onto the one that is about to grow.
export function asked(k, list, hubs) {
  const [first, second] = scaled(list, hubs);
  const at = ASK + k * EVERY;
  if (k % 2 === 0 && at > SCALES[0] - 2 && at < SCALES[0] + 2) return first;
  if (k % 2 === 0 && at > SCALES[1] - 2 && at < SCALES[1] + 2) return second;
  const r = rng(6806 + k * 7);
  r();
  return Math.floor(r() * list.length);
}

// The way a request takes: from the packet down the tree to a service. Service indices.
export function route(list, to) {
  const out = [];
  for (let i = to; i !== null && i !== undefined; i = list[i].parent) out.unshift(i);
  return out;
}

// ---------- what each service is ----------
// Shapes: 0 plain replicas, 1 flat discs (a store), 2 thin plates in a row (a queue),
// 3 cubes on their corners (a cache). Those that lead are plain.
export function kinds(list) {
  list.forEach((s, i) => { s.kind = s.tier < 2 ? 0 : [0, 1, 0, 2, 3][(i * 7 + s.row) % 5]; });
}

// One service dies while the system runs, and another takes its place: a leaf near the
// middle of the view, clear of the card.
export function victim(list, portrait = false) {
  const leaf = list.map((_, i) => i).filter((i) => list[i].tier === 2 && !list.some((s) => s.parent === i));
  const at = portrait ? [2, 11] : [7, 9];
  const far = (i) => Math.hypot(list[i].c[0] - at[0], list[i].c[1] - at[1]);
  return leaf.reduce((best, i) => (far(i) < far(best) ? i : best));
}

// A few carry a name, of the kind any system has.
export function named(list, hubs, dead, portrait = false) {
  const out = [{ service: dead, text: 'auth' }];
  const spots = portrait ? [[-6, 16], [6, 22], [-5, 4], [6, 2], [0, 28]] : [[-11, 14], [13, 17], [-8, 4], [15, 4], [1, 20]];
  // (a phone has no room for the last two: they fall under the header or off the side)
  const wants = [['api', 0], ['db', 1], ['queue', 2], ['cache', 3], ['search', 0]].slice(0, portrait ? 3 : 5);
  wants.forEach(([text, kind], k) => {
    const free = list.map((_, i) => i).filter((i) => !out.some((o) => o.service === i) && (text === 'api' ? hubs.includes(i) : list[i].tier === 2 && list[i].kind === kind));
    const far = (i) => Math.hypot(list[i].c[0] - spots[k][0], list[i].c[1] - spots[k][1]);
    if (free.length) out.push({ service: free.reduce((best, i) => (far(i) < far(best) ? i : best)), text });
  });
  return out;
}

// when the service dies, seconds into the stage: once all is running and the camera is close
export const DIE = 15.2;
export const dieAt = (strike) => Math.max(DIE, strike + BURST + BEAT + 0.4);
export const REBORN = 1.3; // after it died, the first new replica
// when the names show: a while after the beat, once things are quiet, but never so late
// that a late blow leaves no time to read them
export const namesAt = (strike) => Math.max(strike + BURST + BEAT, Math.min(strike + BURST + BEAT + 2.6, 15.4));

// ---------- leaving ----------
// The image layers of the next world, as scenes/worlds.js builds them: heights, half
// widths and which of the four tones each one takes.
export const LAYERS = [-5.4, -4.1, -2.9, -1.9, 2.6, 3.9, 5.2].map((y, l) => ({ y, half: 3.3 + (l % 3) * 0.35, tone: [0, 1, 2, 1, 0, 2, 3][l] }));
export const LAYER_TONES = ['4a0c12', '8c161c', '2c2226', 'b8b0b0'];

// Seconds into the stage. Leaving is a drill: the services fall in, column after column,
// into one rank for each layer of the next world; then the ranks close, lowest first, each
// into its frame. The frames form round the packet, travel with it and come to rest where
// the next stage keeps them.
export const LEAVE = 18.0; // the first column falls in
export const SPREAD = 0.7; // until the last one sets off
export const FORM = 0.95; // to its place in the ranks
export const PEEL = 19.39; // the lowest rank goes into its frame, as the last columns arrive
export const STEP = 0.24; // and then the one above, one snap on every beat
export const LAY = 0.45; // from rank to frame
export const BUILT = PEEL + 6 * STEP + LAY;
export const CARRY = [21.4, 23.1]; // the finished frames are set down at the next stage
export const SWAP = 23.15; // and the next stage's own matter takes over

// Where every cube goes as the scene is left, and when each service sets off.
export function folds(list, places) {
  const order = list.map((_, i) => i).sort((a, b) => list[a].c[1] - list[b].c[1] || list[a].c[0] - list[b].c[0] || a - b);
  const total = places.length;
  const layerOf = new Array(list.length);
  let before = 0;
  for (const i of order) {
    layerOf[i] = Math.min(LAYERS.length - 1, Math.floor(((before + list[i].n / 2) / total) * LAYERS.length));
    before += list[i].n;
  }
  const members = LAYERS.map(() => []);
  places.forEach((place, i) => members[layerOf[place.service]].push(i));
  const out = new Array(total);
  const rank = [];
  members.forEach((mine, l) => {
    const { y, half, tone } = LAYERS[l];
    // round the frame, service after service, so that each keeps one unbroken stretch
    const turn = (s) => Math.atan2(list[s].c[0], list[s].c[1] - 12);
    mine.sort((a, b) => turn(places[a].service) - turn(places[b].service) || places[a].service - places[b].service || a - b);
    const mid = half + 0.56, width = 1.68;
    const each = mine.length / 4;
    mine.forEach((piece, k) => {
      const side = Math.min(3, Math.floor(k / each));
      const first = Math.ceil(side * each), n = Math.ceil((side + 1) * each) - first;
      const len = (mid * 2 + width) / n;
      const a = -mid - width / 2 + (k - first + 0.5) * len;
      const xz = [[a, mid], [mid, -a], [-a, -mid], [-mid, a]][side];
      // along: how long its stretch is, negative on the sides that run in depth
      out[piece] = { p: [xz[0], y, xz[1] - 0.6], along: side % 2 ? -(len - 0.02) : len - 0.02, tone, layer: l };
      if (!rank.includes(places[piece].service)) rank.push(places[piece].service);
    });
  });
  // the ranks: one row for each layer, its services side by side in the order they stood in
  const portrait = list.every((s) => s.col < 5);
  const gapX = portrait ? 2.35 : 3.5;
  const wide = list.reduce((m, s) => Math.max(m, Math.abs(s.c[0])), 1);
  out.go = new Array(list.length);
  out.form = list.map((s) => LEAVE + ((s.c[0] / wide + 1) / 2) * SPREAD);
  out.rank = new Array(list.length);
  out.shrink = portrait ? 0.4 : 0.52;
  LAYERS.forEach(({ y }, l) => {
    const row = rank.filter((s) => layerOf[s] === l).sort((a, b) => list[a].c[0] - list[b].c[0] || a - b);
    row.forEach((s, k) => {
      out.go[s] = PEEL + l * STEP;
      out.rank[s] = [(k - (row.length - 1) / 2) * gapX, y * 2.15, 0];
    });
  });
  return out;
}
