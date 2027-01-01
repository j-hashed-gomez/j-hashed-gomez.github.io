// Stage 10, what it is drawn with. Forty years of matter standing along one road of light:
// every era in its own colours and shapes, all of them boxes (one instanced draw, drawn
// again upside down for the wet ground), the thread that runs through them and the ground.
import { rng, clamp } from '../core/math.js';
import { journeyPoint } from '../core/path.js';
import { MATTER } from '../core/form.js';
import { ERA_COLORS } from './worlds.js';
import { GROUND, ROAD, LOOP, baseAt, frameAt, thread } from './10-arrival.path.js';

const PI = Math.PI;
export const lin = (hex, k = 1) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2) * k);
const f = (n) => n.toFixed(4);

// How a box is surfaced.
const SOLID = 0, WINDOWS = 1, LIGHT = 2, ENVELOPE = 3, RACK = 4, CABINET = 5, BRICK = 6, STONE = 7, SLAB = 8, GLASS = 9;

const yawQuat = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const mulQuat = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

// Every box of the monuments: { era, p, s, q, c, emit, kind, delay }.
// [how much narrower, how much larger than drawn] everything stands
export const SCALE = (tall) => [tall ? 0.74 : 1, tall ? 1.12 : 1.28];

export function monuments(tall, bytes, knots = []) {
  const list = [];
  const r = rng(1010);
  // how much narrower each stretch has to be where the road winds tightly, and how much
  // larger than drawn everything stands, so that it reads from far away
  const [W, K] = SCALE(tall);

  const builder = (era) => {
    const fr = frameAt(era, tall);
    const yaw = Math.atan2(-fr.u[2], fr.u[0]);
    // local: a along the road, h above the ground, b towards the viewer
    const at = (a, h, b) => [fr.p[0] + (fr.u[0] * a * W + fr.v[0] * b) * K, GROUND + h * K, fr.p[2] + (fr.u[2] * a * W + fr.v[2] * b) * K];
    // turn: a further rotation in the local frame, [x,y,z,w]
    const box = (a, h, b, sa, sh, sb, c, { emit = 0, kind = SOLID, turn = null, delay } = {}) => {
      // the local b axis must point the same way as the rotated z axis
      const q = turn ? mulQuat(yawQuat(yaw), turn) : yawQuat(yaw);
      list.push({ era, p: at(a, h, b), s: [sa * W * K, sh * K, sb * K], q, c, emit, kind, delay: delay ?? clamp(h / 18 + r() * 0.25) });
    };
    return { box, at, yaw, frame: fr };
  };

  // 1986: a tunnel of loading stripes, fat square pixels; the far rings are the pilot tone,
  // the rest one ring per real bit of the tape block.
  {
    const { box } = builder(0);
    const red = lin('ff1018'), cyan = lin('00e0f0'), blue = lin('1830ff'), yellow = lin('ffe800');
    const bit = (i) => (bytes[Math.floor(i / 8) % bytes.length] >> (7 - (i % 8))) & 1;
    for (let ring = 0; ring < 11; ring++) {
      const a = -16 + ring * 3.2;
      const data = ring >= 5;
      const c = data ? (bit(ring - 5 + 8) ? yellow : blue) : (ring % 2 ? cyan : red);
      const opts = { emit: 0.46, kind: LIGHT, delay: ring / 22 };
      for (let k = 0; k < 11; k++) box(a, 13.4, -6.5 + k * 1.3, 0.8, 1.16, 1.16, c, opts);
      for (let k = 0; k < 11; k++) {
        for (const side of [-1, 1]) box(a, 0.6 + k * 1.16, side * 6.5, 0.8, 1.04, 1.16, c, opts);
      }
    }
  }

  // 2006: the machine room at night: cabinets, tape reels, lamps.
  {
    const { box } = builder(1);
    const body = lin('2a4a38'), face = lin('39604a'), reel = lin('6ee8a0'), lamp = lin('39ff7a'), amber = lin('ffb000');
    for (const [b, height, count] of [[-7.5, 13, 6], [7.5, 5.5, 5]]) {
      for (let n = 0; n < count; n++) {
        const a = (n - (count - 1) / 2) * 5.6;
        box(a, height / 2, b, 5, height, 3.6, body, { kind: CABINET });
        const front = b + 1.86;
        if (height > 8) {
          for (const h of [9.6, 5.4]) {
            box(a, h, front - 0.02, 4.2, 3.8, 0.1, face, {});
            for (let k = 0; k < 20; k++) {
              const t = (k / 20) * PI * 2;
              box(a + Math.cos(t) * 1.55, h + Math.sin(t) * 1.55, front + 0.2, 0.52, 0.26, 0.3, reel, { emit: 0.16, turn: [0, 0, Math.sin((t + PI / 2) / 2), Math.cos((t + PI / 2) / 2)] });
            }
            for (let k = 0; k < 3; k++) {
              const t = (k / 3) * PI;
              box(a, h, front + 0.22, 2.5, 0.16, 0.14, reel, { emit: 0.1, turn: [0, 0, Math.sin(t / 2), Math.cos(t / 2)] });
            }
          }
        }
        for (let k = 0; k < 7; k++) {
          const on = r() < 0.2 ? amber : lamp;
          box(a - 1.7 + k * 0.56, height - 0.75 - (k % 2) * 0.01, front + 0.05, 0.24, 0.24, 0.08, on, { emit: r() < 0.6 ? 2.2 : 0.35, kind: LIGHT });
        }
      }
    }
  }

  // 2008: the brick bridge, its lamps, and the river of mail under it, spam in red.
  {
    const { box } = builder(2);
    const brick = lin('a4532c'), cap = lin('7a4a32'), mail = lin('e8b774'), paper = lin('fff0d6'), spam = lin('d0141e'), lamp = lin('ffb347');
    const piers = [-16.5, -5.5, 5.5, 16.5];
    for (const a of piers) {
      box(a, 3.6, -8, 2.6, 7.2, 3.2, brick, { kind: BRICK });
      box(a, 12.6, -8, 0.3, 1.6, 0.3, cap, {});
      box(a, 13.7, -8, 0.75, 0.75, 0.75, lamp, { emit: 2.4, kind: LIGHT });
    }
    for (let n = 0; n < 3; n++) {
      const mid = (piers[n] + piers[n + 1]) / 2;
      for (let k = 0; k <= 12; k++) {
        const t = (k / 12) * PI;
        box(mid - Math.cos(t) * 5.5, 5.2 + Math.sin(t) * 4.2, -8, 1.62, 1.1, 2.9, brick,
          { kind: BRICK, turn: [0, 0, Math.sin((PI / 2 - t) / 2), Math.cos((PI / 2 - t) / 2)] });
      }
    }
    for (let k = 0; k < 20; k++) box(-18.5 + k * 1.95, 10.9, -8, 1.93, 1.5, 3.4, brick, { kind: BRICK });
    for (let k = 0; k < 360; k++) {
      const a = -19 + r() * 38;
      const b = -6 + r() * 18;
      const junk = r() < 0.27;
      const c = junk ? spam : r() < 0.25 ? paper : mail;
      const size = 0.75 + r() * 0.5;
      const t = r() * PI;
      box(a, 0.12 + r() * (Math.abs(b) < 3 ? 0.25 : 1.1), b, 2.3 * size, 0.14, 1.5 * size, c,
        { emit: junk ? 0.22 : 0.05, kind: ENVELOPE, turn: yawQuat(t), delay: r() * 0.7 });
    }
  }

  // 2011: the aisle of our own datacentre: racks, link lights, fibre overhead.
  {
    const { box } = builder(3);
    const rack = lin('1c3a58'), green = lin('30ff80'), cyan = lin('29c7ff'), yellow = lin('ffc930'), tray = lin('24384c');
    for (const [b, height] of [[-6, 11.5], [6, 6.5]]) {
      for (let n = 0; n < 10; n++) {
        const a = -15.75 + n * 3.5;
        box(a, height / 2, b, 3.25, height, 3.2, rack, { kind: RACK });
        box(a, height + 0.18, b, 3.3, 0.36, 3.3, tray, {});
        for (let k = 0; k < 4; k++) {
          const c = r() < 0.7 ? green : r() < 0.6 ? cyan : yellow;
          box(a - 1.1 + r() * 2.2, 0.8 + r() * (height - 1.6), b + 1.64, 0.3, 0.16, 0.08, c, { emit: 2.4, kind: LIGHT });
        }
      }
    }
    for (const [b, h, c] of [[-4.6, 13.2, cyan], [-3.9, 12.9, yellow], [4.6, 8.4, cyan]]) {
      for (let k = 0; k < 36; k++) {
        const a = -17.5 + k;
        box(a, h - Math.abs(Math.sin(a * 0.36)) * 0.9, b, 1.04, 0.13, 0.13, c, { emit: 0.75, kind: LIGHT });
      }
    }
  }

  // 2016: the perimeter: a wall of red beams and the two doors, 23 and 443.
  {
    const { box } = builder(4);
    const red = lin('ff1f3a'), deep = lin('b0101f'), metal = lin('3a2030'), steel = lin('4a4660');
    for (let n = 0; n < 30; n++) {
      const a = -17.4 + n * 1.2;
      const h = 8 + ((n * 7) % 11) * 0.72;
      const bright = n % 6 === 2;
      box(a, 0.35, -8.5 - Math.sin((n / 29) * PI) * 2, 0.75, 0.7, 0.75, metal, {});
      box(a, h / 2, -8.5 - Math.sin((n / 29) * PI) * 2, bright ? 0.2 : 0.09, h, bright ? 0.2 : 0.09, bright ? red : deep, { emit: bright ? 1.9 : 1.1, kind: LIGHT });
    }
    // two gates across the road's side: 23 shut with bars, 443 open
    for (const [a, shut] of [[-5, true], [7, false]]) {
      const b = 3.8;
      for (const side of [-1, 1]) box(a + side * 3.1, 4, b, 1.2, 8, 1.6, steel, {});
      box(a, 8.7, b, 7.4, 1.5, 1.8, steel, {});
      for (let k = 0; k < 5; k++) {
        if (shut) box(a, 1.4 + k * 1.4, b, 5.2, 0.16, 0.16, red, { emit: 2, kind: LIGHT });
      }
      box(a, 9.55, b + 0.5, 6.2, 0.18, 0.18, shut ? red : lin('ffffff'), { emit: shut ? 1.6 : 1.1, kind: LIGHT });
    }
  }

  // 2019: the black stone, split with light inside, and the services it became, linked.
  {
    const { box } = builder(5);
    const stone = lin('27314d'), warm = lin('ff9a3c'), blues = [lin('2f6bd8'), lin('3f9ad0'), lin('4a55c0')], wire = lin('5ac8ff');
    for (let ix = 0; ix < 5; ix++) {
      for (let iy = 0; iy < 8; iy++) {
        for (let iz = 0; iz < 3; iz++) {
          const left = ix < 2;
          // the block stands split in two, leaning apart towards the top
          const part = (left ? -1 : 1) * (0.25 + iy * 0.17);
          const t = (r() - 0.5) * 0.08;
          box(-15.5 + ix * 2.3 + part, 1.25 + iy * 2.34, -8.4 + iz * 2.25, 2.24 + r() * 0.12, 2.28 + r() * 0.1, 2.2, stone,
            { kind: STONE, turn: [0, Math.sin(t / 2), 0, Math.cos(t / 2)] });
        }
      }
    }
    for (let iy = 0; iy < 22; iy++) {
      const wide = 0.25 + iy * 0.07;
      box(-12.05 + Math.sin(iy * 2.3) * 0.35, 0.5 + iy * 0.82, -4.9, wide, 0.88, 0.22, warm, { emit: 2.3 - iy * 0.05, kind: LIGHT });
    }
    const hubs = [];
    for (let n = 0; n < 13; n++) {
      const a = -1 + (n % 5) * 4.3 + (r() - 0.5) * 1.4;
      const h = 2 + ((n * 5) % 13) * 0.95;
      const b = (n % 2 ? -1 : 1) * (4.5 + r() * 4);
      const c = blues[n % 3];
      for (let i = 0; i < 8; i++) {
        box(a + (i % 2 - 0.5) * 1.05, h + (Math.floor(i / 2) % 2 - 0.5) * 1.05, b + (Math.floor(i / 4) - 0.5) * 1.05, 0.9, 0.9, 0.9, c, { emit: 0.3, kind: GLASS });
      }
      hubs.push([a, h, b]);
    }
    for (let n = 1; n < hubs.length; n++) {
      const p = hubs[n], q = hubs[Math.floor((n - 1) / 2)];
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const len = Math.hypot(d[0] * W, d[1], d[2]);
      const ux = (d[0] * W) / len, uy = d[1] / len, uz = d[2] / len;
      const angle = Math.acos(clamp(ux, -1, 1));
      const al = Math.hypot(uz, uy) || 1;
      const s = Math.sin(angle / 2);
      box((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, len / W, 0.11, 0.11, wire,
        { emit: 0.8, kind: LIGHT, turn: [0, (-uz / al) * s, (uy / al) * s, Math.cos(angle / 2)] });
    }
  }

  // 2021: the image: seven layers, one on another, round the road.
  {
    const { box } = builder(6);
    const tones = ['b01a22', 'e0303a', '6a5058', 'e0303a', 'b01a22', '6a5058', 'f0e8e4'].map((h) => lin(h));
    tones.forEach((c, l) => {
      const h = 2.4 + l * 1.75;
      const half = 9.2 - (l % 3) * 0.7;
      const opts = { kind: SLAB, emit: l === 6 ? 0.22 : 0.05, delay: l / 8 };
      for (let k = 0; k < 8; k++) {
        const t = -half + (k + 0.5) * (half / 4);
        box(t, h, -half, half / 4 - 0.06, 0.95, 1.8, c, opts);
        box(t, h, half, half / 4 - 0.06, 0.95, 1.8, c, opts);
        if (k > 0 && k < 7) {
          box(-half + 0.9, h, t, 1.8, 0.95, half / 4 - 0.06, c, opts);
          box(half - 0.9, h, t, 1.8, 0.95, half / 4 - 0.06, c, opts);
        }
      }
    });
  }

  // 2022: the city of services at night; one building out, its replica lit beside it.
  {
    const { box } = builder(7);
    const walls = [lin('1a2a52'), lin('22345e'), lin('182444')];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 12; col++) {
        const b = -15 + row * 4.1 + (row >= 4 ? 2.2 : 0) + (r() - 0.5);
        const a = -17.5 + col * 3.2 + (r() - 0.5);
        const back = b < 0;
        let h = back ? 2.2 + Math.pow(r(), 1.6) * 10 : 0.8 + r() * 3;
        const w = 1.9 + r() * 0.9;
        if (Math.abs(b) < 3.4) continue;
        box(a, h / 2, b, w, h, w, walls[(row + col) % 3], { kind: WINDOWS });
        if (back && h > 9 && r() < 0.6) box(a, h + 0.8, b, 0.16, 1.6, 0.16, lin('4fd0ff'), { emit: 2.4, kind: LIGHT });
      }
    }
    // the fallen pod and the healthy one
    for (const [a, c, emit] of [[-3.5, lin('ff2236'), 1.8], [4.5, lin('aee8ff'), 1.3]]) {
      box(a, 4.5, 5.6, 2.4, 9, 2.4, walls[1], { kind: WINDOWS });
      for (const h of [0.25, 9.1]) {
        for (const side of [-1, 1]) {
          box(a, h, 5.6 + side * 1.3, 2.9, 0.24, 0.24, c, { emit, kind: LIGHT });
          box(a + side * 1.3, h, 5.6, 0.24, 0.24, 2.9, c, { emit, kind: LIGHT });
        }
      }
    }
  }

  // 2025: many packets, five lanes that twist into one as they reach the last stop.
  {
    const teal = lin('34f0c8'), violet = lin('8a6bff');
    const from = 7.55, to = 8.96;
    for (let lane = 0; lane < 5; lane++) {
      const c = lane % 2 ? violet : teal;
      const at = (s) => {
        const fr = frameAt(s, tall);
        const k = clamp((to - s) / 0.9);
        const radius = 5.4 * k * k * (3 - 2 * k) * W;
        const a = lane * 1.2566 + (s - from) * 6.2;
        return [fr.p[0] + fr.v[0] * Math.cos(a) * radius, ROAD + Math.max(0, radius) * 0.75 + Math.sin(a) * radius * 0.7, fr.p[2] + fr.v[2] * Math.cos(a) * radius];
      };
      const steps = 70;
      for (let i = 0; i < steps; i++) {
        const s = from + (i / steps) * (to - from), s2 = from + ((i + 1) / steps) * (to - from);
        const p = at(s), q = at(s2);
        const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        const len = Math.hypot(...d);
        const angle = Math.acos(clamp(d[0] / len, -1, 1));
        const al = Math.hypot(d[2], d[1]) || 1;
        const sin = Math.sin(angle / 2);
        list.push({ era: 8, p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], s: [len * 1.04, 0.2, 0.2],
          q: [0, (-d[2] / al) * sin, (d[1] / al) * sin, Math.cos(angle / 2)], c, emit: 0.85, kind: LIGHT, delay: i / steps / 2 });
        if (i % 11 === (lane * 3) % 11 && s < to - 0.25) {
          const yaw = yawQuat(r() * PI);
          list.push({ era: 8, p, s: [1.5, 1.5, 1.5], q: yaw, c: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], emit: 0.22, kind: GLASS, delay: i / steps / 2 });
          list.push({ era: 8, p: [p[0], p[1] + 0.02, p[2]], s: [0.5, 0.5, 0.5], q: yaw, c, emit: 2.4, kind: LIGHT, delay: i / steps / 2 });
        }
      }
    }
  }

  // 2026: where you are, and what is not built yet beyond it.
  {
    const white = lin('cfe6ff'), dim = lin('30486c');
    for (let n = 0; n < 16; n++) {
      const s = 9.14 + n * 0.093;
      const fr = frameAt(s, tall);
      for (const side of [-1, 1]) {
        // paving that has not been laid: it comes one stone at a time
        list.push({ era: 10, p: [fr.p[0] + fr.v[0] * side * 2.6, GROUND + 0.3, fr.p[2] + fr.v[2] * side * 2.6], s: [2.6, 0.6, 1.4],
          q: yawQuat(Math.atan2(-fr.u[2], fr.u[0])), c: dim, emit: 0.08, kind: SOLID, delay: n });
        list.push({ era: 10, p: [fr.p[0] + fr.v[0] * side * 2.6, GROUND + 0.66, fr.p[2] + fr.v[2] * side * 2.6], s: [2.2, 0.08, 0.22],
          q: yawQuat(Math.atan2(-fr.u[2], fr.u[0])), c: white, emit: 1.2, kind: LIGHT, delay: n });
      }
    }
    const { box } = builder(9);
    // the last stop: a solid dais in three steps, its edges lit, and you on top of it
    [[8.4, 0.5], [6.2, 0.95], [4.2, 1.4]].forEach(([half, h], step) => {
      const n = 7;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const a = -half + (i + 0.5) * ((half * 2) / n), b = -half + (j + 0.5) * ((half * 2) / n);
          if (i && j && i < n - 1 && j < n - 1 && step < 2) continue;
          box(a / W, h / 2, b, (half * 2) / n / W - 0.08, h, (half * 2) / n - 0.08, lin('22344f'), { kind: SOLID, delay: step / 5 + (i + j) / 60 });
        }
      }
      for (const side of [-1, 1]) {
        box(0, h + 0.06, side * half, (half * 2) / W, 0.1, 0.14, white, { emit: 0.5 + step * 0.35, kind: LIGHT, delay: 0.4 + step / 8 });
        box((side * half) / W, h + 0.06, 0, 0.14 / W, 0.1, half * 2, white, { emit: 0.5 + step * 0.35, kind: LIGHT, delay: 0.4 + step / 8 });
      }
    });
  }

  // the road itself: one stone after another under the thread, from the first day to this one
  for (let s = 0.02; s < 9.02;) {
    const fr = frameAt(s, tall);
    const a = baseAt(s, tall), b = baseAt(s + 0.01, tall);
    const speed = Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.01;
    const era = Math.round(s);
    const tone = lin(ERA_COLORS[era], 0.07);
    list.push({ era, p: [fr.p[0], GROUND + 0.12, fr.p[2]], s: [1.45, 0.24, 2.7], q: yawQuat(Math.atan2(-fr.u[2], fr.u[0])),
      c: [tone[0] + 0.012, tone[1] + 0.017, tone[2] + 0.032], emit: 0.04, kind: SOLID, delay: r() * 0.2 });
    s += 1.6 / Math.max(8, speed);
  }

  // the knots: a dropped frame lies broken beside the road
  for (const knot of knots) {
    if (knot.id !== 'vlan') continue;
    const fr = frameAt(knot.s - 0.12, tall);
    for (let k = 0; k < 26; k++) {
      const t = k / 26;
      const out = 2 + t * 9;
      list.push({ era: knot.era, p: [fr.p[0] + fr.v[0] * out + (r() - 0.5) * t * 4, GROUND + Math.max(0.25, (1 - t * t) * 3 * (1 - t)), fr.p[2] + fr.v[2] * out + (r() - 0.5) * t * 4],
        s: [0.9 - t * 0.5, 0.3, 0.45], q: mulQuat(yawQuat(r() * PI), [Math.sin(t * r()), 0, 0, Math.cos(t * r())]), c: lin('ff3a4a'), emit: 1.5 - t, kind: LIGHT, delay: t * 0.5 });
    }
  }
  return list;
}

const VERT = /* glsl */`
precision highp float;
attribute vec4 aPos, aScale, aQuat, aColor, aFrom, aFromS, aFromQ, aFromC, aLay;
uniform float uFront, uLay, uBeyond, uMirror, uCalm, uTime, uPulse, uLimit, uResY, uDim;
varying vec3 vN, vW, vLocal, vSize, vRest;
varying vec4 vC;
varying float vKind, vEra, vForm, vShow, vPx;

vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float ease(float k) { return k * k * (3.0 - 2.0 * k); }

void main() {
  float era = aScale.w, delay = aFromS.w;
  vec3 p = aPos.xyz, s = aScale.xyz;
  vec4 q = aQuat, c = aColor;
  // with less movement nothing travels: what was received goes out and what stands there comes up
  float k = clamp((era + 0.9 - uFront - delay * 0.6) / (uCalm > 0.5 ? 1.6 : 0.75), 0.0, 1.0);
  if (era > 9.5) k = clamp((uBeyond - delay * 1.6) / 1.4, 0.0, 1.0);
  float e = ease(k);
  float form = 0.0;
  vShow = 1.0;
  if (aFrom.w > 0.5 && (uCalm < 0.5 || uLay < 0.6)) {
    // it was part of the line received: first it lies down along the road, then it stands
    float l = uCalm > 0.5 ? 0.0 : ease(clamp((uLay - fract(delay * 7.31) * 0.15) / 0.8, 0.0, 1.0));
    float a = aLay.w * 0.5;
    vec3 from = mix(aFrom.xyz, aLay.xyz, l);
    vec3 size = mix(aFrom.w - 1.0 < uLimit ? aFromS.xyz : vec3(0.0), vec3(1.5, 0.1, 0.1), l);
    vec4 fq = normalize(mix(aFromQ, vec4(0.0, sin(a), 0.0, cos(a)), l));
    p = mix(from, p, e);
    if (uCalm < 0.5) p.y += sin(e * 3.14159) * (0.5 + 0.8 * fract(delay * 3.7));
    s = mix(size, s, e);
    q = normalize(mix(fq, dot(fq, q) < 0.0 ? -q : q, e));
    // the old line goes quiet before it moves, so that nothing bright sweeps the picture
    c = mix(mix(aFromC, vec4(aColor.rgb * 0.3, 0.06), uDim), aColor, e);
    form = (1.0 - l) * (1.0 - e);
    if (uCalm > 0.5) {
      e = 0.0;
      p = aFrom.xyz; s = aFrom.w - 1.0 < uLimit ? aFromS.xyz : vec3(0.0); q = aFromQ;
      c = aFromC * (1.0 - clamp(uLay / 0.6, 0.0, 1.0));
      form = 1.0;
    }
  } else {
    // everything else comes up out of the ground
    p.y -= (p.y - ${f(GROUND)} + s.y + 0.6) * (1.0 - e) * (uCalm > 0.5 ? 0.0 : 1.0);
    if (uCalm > 0.5) c *= e;
    if (k <= 0.0) vShow = 0.0;
  }
  // the answer passes under each era and lifts it, stone by stone
  float lift = exp(-pow(abs((era - uPulse + (fract(delay * 5.17) - 0.5) * 0.5) * 2.4), 2.0));
  p.y += lift * (0.9 + 1.6 * fract(delay * 3.31)) * (1.0 - uCalm);
  // the shared matter never draws a piece thinner than two pixels: neither does what takes it over
  vPx = 100.0;
  if (form > 0.0 && s.x > 0.0) {
    float unit = distance((modelMatrix * vec4(p, 1.0)).xyz, cameraPosition) / (projectionMatrix[1][1] * uResY * 0.5);
    float middle = s.x + s.y + s.z - max(s.x, max(s.y, s.z)) - min(s.x, min(s.y, s.z));
    s = mix(s, max(s, vec3(unit * 2.0)), form);
    float wide = max(middle, unit * 2.0);
    c.rgb *= mix(1.0, mix(1.0, max(middle / wide, 0.4), 0.8), form);
    vPx = wide / unit;
  }
  vec3 local = turn(q, position * s * vShow);
  vec4 world = vec4(p + local, 1.0);
  vRest = aPos.xyz + turn(aQuat, position * aScale.xyz);
  vN = turn(q, normal);
  if (uMirror > 0.5) {
    world.y = 2.0 * ${f(GROUND)} - world.y;
    vN.y = -vN.y;
  }
  vec4 w = modelMatrix * world;
  vW = w.xyz;
  vLocal = position;
  vSize = s;
  vC = c;
  vKind = aPos.w;
  vEra = era;
  vForm = form;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uTime, uMirror, uFront, uPulse, uGroundY, uMoving, uShine, uDusk;
uniform vec3 uHaze, uWasRim, uEra[11];
varying vec3 vN, vW, vLocal, vSize, vRest;
varying vec4 vC;
varying float vKind, vEra, vForm, vShow, vPx;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  float height = (vW.y - uGroundY) * (uMirror > 0.5 ? -1.0 : 1.0);
  vec3 n = normalize(vN);
  vec3 view = cameraPosition - vW;
  float dist = length(view);
  vec3 v = view / dist;
  // distance to the nearest edge of the face, in world units
  vec3 d = (0.5 - abs(vLocal)) * vSize;
  float edgeD = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
  // the face's own coordinates
  vec3 a = abs(vLocal);
  vec2 face = a.x > a.y && a.x > a.z ? vec2(vLocal.z * vSize.z, vLocal.y * vSize.y)
    : a.y > a.z ? vec2(vLocal.x * vSize.x, vLocal.z * vSize.z) : vec2(vLocal.x * vSize.x, vLocal.y * vSize.y);
  float top = step(max(a.x, a.z), a.y);
  float px = max(fwidth(edgeD), fwidth(face.y)) + 1e-4;
  float flap = abs(vLocal.z + 0.5 - abs(vLocal.x) * 1.1 - 0.05) * vSize.z;
  // (what was just received may still hang below the ground that is coming in)
  if ((height < -0.02 && vForm < 0.001) || vShow < 0.5 || (uMirror > 0.5 && vForm > 0.001)) discard;

  float edge = 1.0 - smoothstep(0.0, max(0.07, px * 1.3), edgeD);
  // fine detail stays quiet while the view is moving fast over it, so that it cannot flicker
  float still = 1.0 - uMoving;
  edge *= clamp(0.16 / px, 0.15, 1.0) * (0.35 + 0.65 * still);
  int kind = int(vKind + 0.5);
  vec3 base = vC.rgb;
  float diff = max(dot(n, normalize(vec3(-0.45, 0.8, 0.42))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.6, 0.1, 0.8))), 0.0);
  float fres = pow(max(1.0 - abs(dot(n, v)), 0.0), 3.0);
  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.25, 0.55, -0.8))), 0.0), 20.0);
  int era = int(clamp(vEra, 0.0, 10.0) + 0.5);
  vec3 tint = uEra[era];
  vec3 light = vec3(0.055, 0.065, 0.1) + vec3(0.5, 0.6, 0.85) * diff * 0.85 + tint * fill * 0.3;
  // the road lights what stands beside it, from below
  light += tint * exp(-max(height, 0.0) / 3.5) * (0.28 - 0.18 * n.y);
  vec3 col = base * light + vec3(0.35, 0.45, 0.7) * (fres * 0.035 + spec * 0.12);
  col += (base * 0.9 + tint * 0.04 + vec3(0.012, 0.018, 0.035)) * edge * (0.35 + 0.65 * max(n.y, fill));
  float lit = vC.a;

  if (kind == ${WINDOWS}) {
    if (top < 0.5) {
      vec2 g = face * vec2(1.35, 1.1);
      vec2 cell = floor(g);
      vec2 w = fract(g) - 0.5;
      float h = hash(cell + floor(vRest.xz * 0.37));
      float sharp = clamp(0.5 / (px * 1.35), 0.0, 1.0);
      float pane = (1.0 - smoothstep(0.26, 0.26 + px * 1.35, abs(w.x))) * (1.0 - smoothstep(0.28, 0.28 + px * 1.2, abs(w.y)));
      float on = step(0.66, h);
      col += mix(vec3(1.0, 0.52, 0.16), vec3(0.2, 0.7, 1.0), step(0.93, h)) * mix(0.09, on * pane, sharp * still * still) * 1.15;
    } else {
      col += vec3(0.04, 0.09, 0.2) * edge;
    }
  } else if (kind == ${LIGHT}) {
    col = base * (0.18 + lit * (0.75 + 0.25 * diff) * (0.4 + 0.6 * still) + edge * 0.4);
    lit = 0.0;
  } else if (kind == ${ENVELOPE}) {
    if (top > 0.5) col *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, max(0.09, px * 1.4), flap));
  } else if (kind == ${RACK}) {
    if (top < 0.5) {
      float unit = fract(face.y * 1.25);
      col *= 0.45 + 0.75 * smoothstep(0.06, 0.06 + px * 1.4, unit);
      vec2 g = vec2(face.x * 4.0, face.y * 1.25);
      float h = hash(floor(g) + floor(vRest.xz * 0.61));
      float dot1 = step(0.88, h) * step(abs(fract(g.x) - 0.5), 0.28) * step(abs(unit - 0.55), 0.14);
      col += (h > 0.965 ? vec3(0.9, 0.6, 0.05) : vec3(0.05, 0.9, 0.35)) * mix(0.03, dot1 * 1.7, clamp(0.12 / px, 0.0, 1.0) * still * still);
    }
  } else if (kind == ${CABINET}) {
    float seam = abs(fract(face.y * 0.33) - 0.5);
    col *= 1.0 - 0.35 * (1.0 - smoothstep(0.02, 0.02 + px * 0.6, seam));
    col += vec3(0.01, 0.075, 0.03) * edge;
  } else if (kind == ${BRICK}) {
    vec2 g = vec2(face.x * 1.1, face.y * 2.2);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    float mortar = max(step(fract(g.y), 0.12), step(fract(g.x), 0.06));
    col *= mix(1.0, (1.0 - mortar * 0.5) * (0.8 + 0.4 * hash(floor(g))), clamp(0.2 / px, 0.0, 1.0));
  } else if (kind == ${STONE}) {
    float grain = hash(floor(vRest.xy * 1.6)) * 0.35 + hash(floor(vRest.xy * 0.45 + 7.0)) * 0.5;
    col = base * (0.25 + diff * 0.9 + grain * 0.35) + vec3(0.04, 0.06, 0.11) * (fres + edge * 0.9);
    // warmth from the split, on the faces that look into it
    col += vec3(1.0, 0.42, 0.1) * exp(-abs(height - 5.0) / 6.0) * max(-n.z, 0.0) * 0.06;
  } else if (kind == ${SLAB}) {
    col += base * 0.08 + vec3(0.5, 0.2, 0.18) * edge * top * 0.25;
  } else if (kind == ${GLASS}) {
    col = base * (0.16 + diff * 0.35 + fres * 0.9) + base * edge * 2.4;
  }
  col += base * lit * (0.5 + 0.5 * still);
  // and everything stays a step lower while the view travels
  col *= 1.0 - 0.22 * uMoving * (1.0 - vForm);
  // on the way back each stretch is lit in its own colour, so that the eras can be told apart
  // (what shines by itself, the loading stripes above all, is turned down: it passes close)
  col = kind == ${LIGHT} ? col * (1.0 - 0.45 * uDusk) : col + (base * 0.18 + tint * 0.05) * uDusk;

  // the answer running the road from 1986 to you lights each era as it passes
  float near = exp(-pow(abs((vEra - uPulse) * 2.2), 2.0));
  col *= 1.0 + near * 0.8;

  // matter just received looks as the shared matter did, fog and all
  if (vForm > 0.0) {
    float pulse = 0.55 + 2.2 * pow(fract(vW.z * 0.006 + uTime * 0.16), 10.0);
    float lamp = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
    float gleam = pow(max(dot(reflect(-v, n), normalize(vec3(0.3, 0.5, -0.8))), 0.0), 24.0);
    float rimline = (1.0 - smoothstep(0.0, max(0.012, px * 1.3), edgeD)) * mix(0.3, 1.0, smoothstep(3.0, 9.0, vPx));
    vec3 was = base * (0.1 + lamp * 0.55) + uWasRim * (fres * 0.05 + gleam * 0.18)
      + (base * 1.6 + uWasRim * 0.035) * rimline * (0.35 + 0.65 * lamp) + base * vC.a * pulse * (1.0 + rimline);
    was = mix(was, uHaze * 0.55, 1.0 - exp(-pow(dist * 0.02, 1.6)));
    col = mix(col, was, vForm);
  }
  float haze = smoothstep(150.0, 620.0, dist) * 0.5 * (1.0 - vForm);
  col = mix(col, uHaze * 0.6, haze);
  if (uMirror > 0.5) col *= 0.75 * exp(-height / 7.0) * uShine;
  gl_FragColor = vec4(col, 1.0);
}`;

const THREAD_VERT = /* glsl */`
attribute float aS, aD;
uniform float uWidth, uGroundY, uMirror, uPulse;
varying float vS, vD;
varying vec3 vN, vV, vW;
void main() {
  // it swells where the answer is
  float swell = exp(-pow(abs((aS - uPulse) * 2.4), 2.0));
  vec3 p = position + normal * uWidth * (1.0 + swell * 2.0);
  if (uMirror > 0.5) p.y = 2.0 * uGroundY - p.y;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vS = aS; vD = aD; vW = w.xyz;
  vN = normal; vV = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const THREAD_FRAG = /* glsl */`
precision highp float;
uniform vec3 uEra[11];
uniform float uFront, uTime, uPulse, uAnswered, uMirror, uShow, uBack, uMoving, uShine, uDusk, uNear;
varying float vS, vD;
varying vec3 vN, vV, vW;
void main() {
  int i = int(clamp(floor(vS), 0.0, 9.0));
  // one colour to each stretch, turning into the next one between them
  vec3 c = mix(uEra[i], uEra[min(i + 1, 9)], smoothstep(0.38, 0.62, vS - float(i)));
  float lit = smoothstep(uFront - 0.35, uFront + 0.15, vS);
  float core = 0.6 + 0.4 * abs(dot(normalize(vN), normalize(vV)));
  // packets still travelling it, slowly
  float t = fract(vD / 46.0 - uTime * 0.16);
  float packet = smoothstep(0.86, 0.985, t) * (1.0 - smoothstep(0.985, 1.0, t));
  float answer = exp(-pow(abs((vS - uPulse) * 3.0), 2.0));
  float ahead = 1.0 - smoothstep(9.05, 10.55, vS);
  vec3 col = c * core * (mix(0.07, 0.95, lit) + packet * lit * 1.5 * (1.0 - uMoving) + uAnswered * 0.35 * lit);
  col += vec3(1.0, 0.98, 0.95) * answer * 2.6 * lit;
  col *= (uMirror > 0.5 ? uShine : 1.0) * (1.0 - 0.38 * uMoving) * (1.0 - 0.25 * uDusk);
  col *= vS > 9.0 ? ahead * (0.35 + 0.65 * step(0.45, fract(vD * 0.22 - uTime * 0.1))) : 1.0;
  if (uMirror > 0.5) col *= 0.3 * exp(-max(0.0, uBack - vW.y) / 6.0);
  // on the way back the road gives way where it comes close: no stroke of light across the lens
  float near = 1.0 - uNear * (1.0 - smoothstep(16.0, 40.0, length(vV)));
  gl_FragColor = vec4(col, uShow * near);
}`;

const GROUND_FRAG = /* glsl */`
precision highp float;
uniform vec3 uHaze, uEra[11], uAt[10];
uniform float uPresence, uFront, uPulse, uOpaque, uShock;
varying vec3 vW, vO;
void main() {
  float dist = length(cameraPosition - vW);
  vec3 col = vec3(0.0016, 0.0027, 0.0075);
  float ringD[10];
  float w = fwidth(vO.x) + fwidth(vO.z);
  for (int i = 0; i < 10; i++) {
    vec2 d = vO.xz - uAt[i].xz;
    float l = length(d);
    float lit = smoothstep(uFront - 0.7, uFront + 0.3, float(i));
    float answer = exp(-pow(abs((float(i) - uPulse) * 1.6), 2.0));
    // a pool of its colour, and the ring it left where it happened
    col += uEra[i] * lit * (exp(-l * l / 260.0) * 0.05 + exp(-l * l / 1500.0) * 0.012) * (1.0 + answer * 1.4);
    float ring = 1.0 - smoothstep(0.05, 0.05 + w, abs(l - uAt[i].y));
    col += uEra[i] * lit * ring * (0.06 + answer * 0.8);
  }
  // and where it arrives, the ground answers once: a ring that spreads from you
  if (uShock >= 0.0) {
    float l = length(vO.xz);
    float band = exp(-pow(abs((l - uShock * 95.0) / (3.0 + uShock * 9.0)), 2.0));
    col += vec3(0.5, 0.72, 1.0) * band * 0.55 * exp(-uShock * 1.9);
  }
  float far = smoothstep(220.0, 700.0, dist);
  col = mix(col, uHaze * 0.35, far);
  float edge = 1.0 - smoothstep(330.0, 560.0, length(vO.xz + vec2(40.0, 60.0)));
  gl_FragColor = vec4(col, uOpaque * uPresence * edge);
}`;

const PLAIN_VERT = 'varying vec3 vW, vO; void main(){ vO = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

// received: the form handed over, with its origin; tall: the shape of the screen.
export function createArt(THREE, { tall, vertical, bytes, knots, received }) {
  const list = monuments(tall, bytes, knots);
  const r = rng(2026);
  const N = MATTER + list.length;
  const names = ['aPos', 'aScale', 'aQuat', 'aColor', 'aFrom', 'aFromS', 'aFromQ', 'aFromC', 'aLay'];
  const arrays = Object.fromEntries(names.map((n) => [n, new Float32Array(Math.max(list.length, MATTER) * 4)]));
  const count = Math.max(list.length, MATTER);
  const write = (i, m) => {
    arrays.aPos.set([...m.p, m.kind], i * 4);
    arrays.aScale.set([...m.s, m.era], i * 4);
    arrays.aQuat.set(m.q, i * 4);
    arrays.aColor.set([...m.c, m.emit], i * 4);
    arrays.aFromS[i * 4 + 3] = m.delay;
  };
  list.forEach((m, i) => write(i, m));

  // Give every box received a monument box to become, of the era it stood for.
  const origin = received.origin;
  const slotsOf = Array.from({ length: 10 }, () => []);
  list.forEach((m, i) => { if (m.era < 10) slotsOf[Math.round(m.era)].push(i); });
  for (const slots of slotsOf) {
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  }
  const spare = [];
  const samples = [];
  for (let k = 0; k <= 180; k++) samples.push(journeyPoint(k / 20, vertical));
  for (let i = 0; i < MATTER; i++) {
    const p = [0, 1, 2].map((k) => received.pos[i * 3 + k] - origin[k]);
    const s = [0, 1, 2].map((k) => received.scale[i * 3 + k]);
    if (s[0] === 0) continue;
    let best = 0, distance = Infinity;
    for (let k = 0; k <= 180; k++) {
      const d = (samples[k][0] - received.pos[i * 3]) ** 2 + (samples[k][1] - received.pos[i * 3 + 1]) ** 2;
      if (d < distance) { distance = d; best = k / 20; }
    }
    const era = Math.round(best);
    let slot = slotsOf[era].pop();
    if (slot === undefined) {
      const near = slotsOf.findIndex((x) => x.length);
      slot = near < 0 ? undefined : slotsOf[near].pop();
    }
    if (slot === undefined) { spare.push(i); continue; }
    const fr = frameAt(best, tall);
    const side = (r() - 0.5) * (era >= 8 ? 2.4 : 1.4);
    // which of the shared boxes it was, for the quality cut the engine makes
    arrays.aFrom.set([...p, 1 + i / MATTER], slot * 4);
    arrays.aFromS.set(s, slot * 4);
    arrays.aFromQ.set(received.quat.slice(i * 4, i * 4 + 4), slot * 4);
    arrays.aFromC.set(received.color.slice(i * 4, i * 4 + 4), slot * 4);
    arrays.aLay.set([fr.p[0] + fr.v[0] * side, ROAD - 0.35, fr.p[2] + fr.v[2] * side, Math.atan2(-fr.u[2], fr.u[0])], slot * 4);
  }

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = cube.index;
  geo.setAttribute('position', cube.getAttribute('position'));
  geo.setAttribute('normal', cube.getAttribute('normal'));
  for (const name of names) geo.setAttribute(name, new THREE.InstancedBufferAttribute(arrays[name].subarray(0, count * 4), 4));
  geo.instanceCount = count;

  const eras = [...ERA_COLORS.map((h) => new THREE.Color(`#${h}`)), new THREE.Color('#9fc4ff')];
  // white would swallow the last stretch: a clear blue-white
  eras[9] = new THREE.Color('#a8d0ff');
  const shared = {
    uTime: { value: 0 }, uFront: { value: 10 }, uPulse: { value: -5 }, uEra: { value: eras },
    uHaze: { value: new THREE.Color() }, uGroundY: { value: 0 }, uMoving: { value: 0 }, uShine: { value: 0 }, uDusk: { value: 0 },
  };
  const blockUniforms = (mirror) => ({ ...shared, uMirror: { value: mirror }, uLay: { value: 0 }, uBeyond: { value: 0 }, uCalm: { value: 0 },
    uLimit: { value: 1 }, uResY: { value: 800 }, uDim: { value: 0 }, uWasRim: { value: new THREE.Color('#bcd8ff') } });
  const own = blockUniforms(0);
  const mirrored = { ...own, uMirror: { value: 1 } };
  const blocks = (uniforms, side) => {
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side }));
    mesh.frustumCulled = false;
    return mesh;
  };
  const solid = blocks(own, THREE.FrontSide);
  const mirror = blocks(mirrored, THREE.BackSide);
  mirror.renderOrder = -6;

  // The thread: a tube along the road.
  const path = thread(tall, knots);
  const SIDES = 6;
  const pos = new Float32Array(path.length * SIDES * 3), nor = new Float32Array(path.length * SIDES * 3);
  const aS = new Float32Array(path.length * SIDES), aD = new Float32Array(path.length * SIDES);
  const index = [];
  const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let along = 0;
  path.forEach((p, i) => {
    const prev = path[Math.max(0, i - 1)], next = path[Math.min(path.length - 1, i + 1)];
    if (i) along += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    t.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    a.crossVectors(t, up);
    if (a.lengthSq() < 0.01) a.set(1, 0, 0).cross(t);
    a.normalize();
    b.crossVectors(a, t).normalize();
    for (let k = 0; k < SIDES; k++) {
      const angle = (k / SIDES) * PI * 2;
      const v = i * SIDES + k;
      nor.set([a.x * Math.cos(angle) + b.x * Math.sin(angle), a.y * Math.cos(angle) + b.y * Math.sin(angle), a.z * Math.cos(angle) + b.z * Math.sin(angle)], v * 3);
      pos.set(p.slice(0, 3), v * 3);
      aS[v] = p[3];
      aD[v] = along;
      if (i < path.length - 1) {
        const n = i * SIDES + ((k + 1) % SIDES);
        index.push(v, n, v + SIDES, n, n + SIDES, v + SIDES);
      }
    }
  });
  const tube = new THREE.BufferGeometry();
  tube.setIndex(index);
  tube.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tube.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  tube.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  tube.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
  const threadOwn = { ...shared, uWidth: { value: 0.42 }, uMirror: { value: 0 }, uShow: { value: 0 }, uAnswered: { value: 0 }, uBack: { value: 0 }, uNear: { value: 0 } };
  const threadMesh = (mirrorValue) => {
    const mesh = new THREE.Mesh(tube, new THREE.ShaderMaterial({ vertexShader: THREAD_VERT, fragmentShader: THREAD_FRAG,
      uniforms: { ...threadOwn, uMirror: { value: mirrorValue } }, side: THREE.DoubleSide, transparent: true }));
    mesh.frustumCulled = false;
    return mesh;
  };
  const line = threadMesh(0);
  line.renderOrder = 1; // over the ground
  const lineMirror = threadMesh(1);
  lineMirror.renderOrder = -6;

  const plane = new THREE.PlaneGeometry(1300, 1300);
  plane.rotateX(-PI / 2);
  plane.translate(0, GROUND, 0);
  const at = Array.from({ length: 10 }, (_, i) => {
    const p = baseAt(i, tall);
    return new THREE.Vector3(p[0], tall ? 17 : 24, p[2]);
  });
  const groundOwn = { ...shared, uAt: { value: at }, uPresence: { value: 0 }, uOpaque: { value: 0.86 }, uShock: { value: -1 } };
  const ground = new THREE.Mesh(plane, new THREE.ShaderMaterial({ vertexShader: PLAIN_VERT, fragmentShader: GROUND_FRAG, uniforms: groundOwn, transparent: true, depthWrite: false }));
  ground.frustumCulled = false;

  const objects = [mirror, lineMirror, ground, solid, line];
  return {
    objects,
    path,
    count,
    triangles: { blocks: count * 12, thread: index.length / 3, ground: 2 },
    uniforms: { shared, blocks: own, mirror: mirrored, thread: threadOwn, ground: groundOwn, threadShow: [line.material.uniforms, lineMirror.material.uniforms] },
    solid, mirror, line, lineMirror, ground,
    knotTop: (knot) => { const p = baseAt(knot.s, tall); return [p[0], ROAD + LOOP * 2, p[2]]; },
    dispose() {
      geo.dispose();
      tube.dispose();
      plane.dispose();
      for (const o of objects) o.material.dispose();
    },
  };
}
