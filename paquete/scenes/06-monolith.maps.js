// The two pictures the Monolith computes for itself: the grain of the stone and the
// map of its fracture. Both are seeded and pure.
import { rng, clamp } from '../core/math.js';
import { BLOCK, GROUND, STRIKE, cubes, skew } from './06-monolith.layout.js';

// Tileable value noise: R, G are the slope of the surface, B its height, A a fine speckle.
export function grain(size = 256) {
  const r = rng(6406);
  const height = new Float32Array(size * size);
  let weight = 0;
  for (let cells = 4, amp = 1; cells <= 128; cells *= 2, amp *= 0.58) {
    const lattice = Float32Array.from({ length: cells * cells }, r);
    const at = (i, j) => lattice[(j % cells) * cells + (i % cells)];
    for (let y = 0; y < size; y++) {
      const v = (y / size) * cells, j = Math.floor(v), fy = v - j, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const u = (x / size) * cells, i = Math.floor(u), fx = u - i, sx = fx * fx * (3 - 2 * fx);
        const low = at(i, j) + (at(i + 1, j) - at(i, j)) * sx;
        const high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
        height[y * size + x] += (low + (high - low) * sy) * amp;
      }
    }
    weight += amp;
  }
  const data = new Uint8Array(size * size * 4);
  const h = (x, y) => height[((y + size) % size) * size + ((x + size) % size)] / weight;
  const byte = (v) => Math.round(clamp(v) * 255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = byte(0.5 + (h(x - 1, y) - h(x + 1, y)) * 9);
      data[i + 1] = byte(0.5 + (h(x, y - 1) - h(x, y + 1)) * 9);
      data[i + 2] = byte(0.5 + (h(x, y) - 0.5) * 1.8);
      data[i + 3] = byte(r());
    }
  }
  return { data, size };
}

// Hewn stone: flat facets, each tilted its own way. R, G the tilt, B how close to a ridge,
// A the tone of the facet.
export function facets(size = 256, cells = 9) {
  const r = rng(6450);
  const seeds = Array.from({ length: cells * cells }, (_, i) => ({ x: (i % cells) + r(), y: Math.floor(i / cells) + r(), tx: r(), ty: r(), tone: r() }));
  const data = new Uint8Array(size * size * 4);
  const bend = grain(size).data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // ridges wander: the cells are read through a little noise
      const u = (x / size) * cells + (bend[i] / 255 - 0.5) * 0.7, v = (y / size) * cells + (bend[i + 1] / 255 - 0.5) * 0.7;
      let first = 9, second = 9, hit = seeds[0];
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ci = Math.floor(u) + di, cj = Math.floor(v) + dj;
          const s = seeds[((cj + cells) % cells) * cells + ((ci + cells) % cells)];
          const d = Math.hypot(u - (s.x + ci - ((ci + cells) % cells)), (v - (s.y + cj - ((cj + cells) % cells))) * 0.75);
          if (d < first) { second = first; first = d; hit = s; } else if (d < second) second = d;
        }
      }
      data[i] = Math.round(hit.tx * 255);
      data[i + 1] = Math.round(hit.ty * 255);
      data[i + 2] = Math.round(clamp(1 - (second - first) * 6) * 255);
      data[i + 3] = Math.round(hit.tone * 255);
    }
  }
  return { data, size };
}

export const CRACK_REACH = 2.4; // units the distance channel can hold

// The edges of the cubes as they show on the front face, as a graph: the only lines
// along which the block can come apart.
export function seams(list) {
  const front = list.filter((c) => Math.abs(c.p[2] + c.size / 2 - BLOCK.front) < 1e-6);
  const key = (x, y) => `${x.toFixed(2)},${y.toFixed(2)}`;
  const nodes = new Map();
  const node = (x, y) => {
    const k = key(x, y);
    if (!nodes.has(k)) nodes.set(k, { p: [x, y], next: new Set() });
    return nodes.get(k);
  };
  for (const { p, size } of front) {
    for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) node(p[0] + sx * size, p[1] + sy * size);
  }
  const join = (a, b) => { a.next.add(b); b.next.add(a); };
  for (const { p, size } of front) {
    const h = size / 2;
    for (const [ax, ay, bx, by] of [[-h, -h, h, -h], [-h, h, h, h], [-h, -h, -h, h], [h, -h, h, h]]) {
      // a long edge is split where a smaller neighbour has a corner on it
      const mid = nodes.get(key(p[0] + (ax + bx) / 2, p[1] + (ay + by) / 2));
      const a = node(p[0] + ax, p[1] + ay), b = node(p[0] + bx, p[1] + by);
      if (mid) { join(a, mid); join(mid, b); } else join(a, b);
    }
  }
  return nodes;
}

// The fracture on the front face. R: distance to the nearest crack. G: how far along the
// cracks that point is from the strike, so that light can run out from the blow.
export function fracture(scale = 24, list = cubes()) {
  const width = BLOCK.w * scale, height = BLOCK.h * scale;
  const dist = new Float32Array(width * height).fill(CRACK_REACH);
  const along = new Float32Array(width * height).fill(1e9);
  const r = rng(6506);
  const segments = [];
  const nodes = seams(list);
  const all = [...nodes.values()];
  // the corners where they really are
  for (const n of all) { n.grid = n.p; const d = skew(...n.p); n.p = [n.p[0] + d[0], n.p[1] + d[1]]; }
  const nearest = (x, y) => all.reduce((best, n) => (Math.hypot(n.p[0] - x, n.p[1] - y) < Math.hypot(best.p[0] - x, best.p[1] - y) ? n : best));

  // one seam, not quite ruled: stone does not part along a perfect line
  function lay(a, b, travelled, depth) {
    const len = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
    const off = (r() - 0.5) * 0.22;
    const mid = [(a.p[0] + b.p[0]) / 2 - ((b.p[1] - a.p[1]) / len) * off, (a.p[1] + b.p[1]) / 2 + ((b.p[0] - a.p[0]) / len) * off];
    segments.push([a.p, mid, travelled, depth], [mid, b.p, travelled + len / 2, depth]);
    return len;
  }
  // a split walks from seam to seam towards where it is going
  const used = new Set();
  function split(start, goal, travelled, depth, length = 90) {
    let at = start, done = 0;
    const path = [{ at, done: travelled }];
    const seen = new Set([at]);
    while (done < length) {
      const want = Math.atan2(goal[1] - at.p[1], goal[0] - at.p[0]);
      let best = null, score = -Infinity;
      const before = path.length > 1 ? path[path.length - 2].at : null;
      for (const next of at.next) {
        if (seen.has(next)) continue;
        const heading = Math.atan2(next.p[1] - at.p[1], next.p[0] - at.p[0]);
        const turn = Math.cos(heading - want);
        // it does not run straight for long
        const straight = before ? Math.max(0, Math.cos(heading - Math.atan2(at.p[1] - before.p[1], at.p[0] - before.p[0]))) : 0;
        const s = turn * 1.1 + r() * 1.1 - straight * 0.5 - (used.has(next) ? 0.35 : 0);
        if (s > score) { score = s; best = next; }
      }
      if (!best || Math.hypot(goal[0] - at.p[0], goal[1] - at.p[1]) < 2.5) break;
      done += lay(at, best, travelled + done, depth);
      at = best;
      seen.add(at);
      used.add(at);
      path.push({ at, done: travelled + done });
    }
    return path;
  }
  const from = nearest(STRIKE[0], STRIKE[1]);
  const at = (angle, d) => [clamp(STRIKE[0] + Math.cos(angle) * d, -BLOCK.w / 2, BLOCK.w / 2), clamp(STRIKE[1] + Math.sin(angle) * d, GROUND, GROUND + BLOCK.h)];
  // the first to open climbs the whole face; the others leave for its edges
  const main = [[1.66, 46], [-1.38, 9], [0.12, 26], [3.0, 24], [0.86, 34], [2.3, 30]].map(([angle, len]) => split(from, at(angle, len), 0, 0));
  // where two of them are close, a slab comes loose between them
  const part = (line, k) => line[Math.floor(line.length * k)];
  [[0, 4, 0.3, 0.45], [0, 5, 0.5, 0.55], [2, 4, 0.55, 0.45], [3, 5, 0.6, 0.55], [2, 1, 0.45, 0.8]].forEach(([i, j, ki, kj]) => {
    const p = part(main[i], ki), q = part(main[j], kj);
    split(p.at, q.at.p, p.done, 1);
  });
  // crushed stone around the point of impact: the small cubes there all come apart
  for (const a of all) {
    for (const b of a.next) {
      const x = (a.p[0] + b.p[0]) / 2, y = (a.p[1] + b.p[1]) / 2;
      const d = Math.hypot(x - STRIKE[0], y - STRIKE[1]);
      if ((a.p[0] < b.p[0] || (a.p[0] === b.p[0] && a.p[1] < b.p[1])) && d < 3.6 && r() < 0.8) lay(a, b, d, 2);
    }
  }
  // and from the blow itself to the nearest corner of the stones
  segments.push([[STRIKE[0], STRIKE[1]], from.p, 0, 0]);

  const longest = segments.reduce((m, s) => Math.max(m, s[2]), 0);
  for (const [a, b, start, depth] of segments) {
    const pad = CRACK_REACH;
    const x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - pad + BLOCK.w / 2) * scale));
    const x1 = Math.min(width - 1, Math.ceil((Math.max(a[0], b[0]) + pad + BLOCK.w / 2) * scale));
    const y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - pad - GROUND) * scale));
    const y1 = Math.min(height - 1, Math.ceil((Math.max(a[1], b[1]) + pad - GROUND) * scale));
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1e-6;
    const len = Math.sqrt(len2);
    // forks read as finer than their trunk
    const finer = depth * 0.02;
    for (let y = y0; y <= y1; y++) {
      const py = y / scale + GROUND - a[1];
      for (let x = x0; x <= x1; x++) {
        const px = x / scale - BLOCK.w / 2 - a[0];
        const k = clamp((px * dx + py * dy) / len2);
        const d = Math.hypot(px - dx * k, py - dy * k) + finer;
        const i = y * width + x;
        if (d < dist[i]) { dist[i] = d; along[i] = start + len * k; }
      }
    }
  }
  const data = new Uint8Array(width * height * 2);
  for (let i = 0; i < dist.length; i++) {
    data[i * 2] = Math.round(clamp(dist[i] / CRACK_REACH) * 255);
    data[i * 2 + 1] = Math.round(clamp(along[i] / longest) * 255);
  }
  return { data, width, height, segments: segments.length, lines: segments.map((x) => [x[0], x[1]]) };
}
