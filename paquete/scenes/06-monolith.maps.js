// The two pictures the Monolith computes for itself: the grain of the stone and the
// map of its fracture. Both are seeded and pure.
import { rng, clamp } from '../core/math.js';
import { BLOCK, GROUND, STRIKE } from './06-monolith.layout.js';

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

// The fracture on the front face. R: distance to the nearest crack. G: how far along the
// cracks that point is from the strike, so that light can run out from the blow.
export function fracture(scale = 24) {
  const width = BLOCK.w * scale, height = BLOCK.h * scale;
  const dist = new Float32Array(width * height).fill(CRACK_REACH);
  const along = new Float32Array(width * height).fill(1e9);
  const r = rng(6506);
  const segments = [];
  const limit = (p) => [clamp(p[0], -BLOCK.w / 2, BLOCK.w / 2), clamp(p[1], GROUND, GROUND + BLOCK.h)];

  // a split runs from one end to the other: a few long bends, roughened again and again,
  // as stone breaks, and not branching like a tree
  function split(a, b, rough, travelled, depth) {
    let line = [a, b];
    for (let level = 0; level < 6; level++) {
      const next = [line[0]];
      for (let i = 1; i < line.length; i++) {
        const p = line[i - 1], q = line[i];
        const off = (r() - 0.5) * (level < 2 ? rough : rough * 0.7);
        next.push(limit([(p[0] + q[0]) / 2 - (q[1] - p[1]) * off, (p[1] + q[1]) / 2 + (q[0] - p[0]) * off]), q);
      }
      line = next;
    }
    let done = 0;
    for (let i = 1; i < line.length; i++) {
      segments.push([line[i - 1], line[i], travelled + done, depth]);
      done += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    }
    return line;
  }
  const from = [STRIKE[0], STRIKE[1]];
  const at = (angle, d, o = from) => limit([o[0] + Math.cos(angle) * d, o[1] + Math.sin(angle) * d]);
  // the first to open climbs the whole face; the others leave for its edges
  const main = [[1.66, 46], [-1.38, 9], [0.2, 26], [2.94, 24], [0.92, 34], [2.3, 30]].map(([angle, len]) => split(from, at(angle, len), 0.34, 0, 0));
  // where two of them are close, a slab comes loose between them
  const part = (line, k) => line[Math.floor(line.length * k)];
  [[0, 4, 0.3, 0.34], [0, 5, 0.52, 0.46], [2, 4, 0.55, 0.4], [3, 5, 0.6, 0.5], [2, 1, 0.45, 0.8]].forEach(([i, j, ki, kj]) => {
    const p = part(main[i], ki), q = part(main[j], kj);
    split(p, q, 0.4, Math.hypot(p[0] - from[0], p[1] - from[1]), 1);
  });
  // crushed stone around the point of impact
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + r() * 0.3;
    split(at(a, 1.1 + r()), at(a + 0.6 + r() * 0.3, 1.1 + r() * 1.3), 0.3, 1.5, 2);
  }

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
  return { data, width, height, segments: segments.length };
}
