// The matter of each era. Coordinates are relative to where the packet rests (0,0,0);
// the camera looks towards -z from about 8 units away, so the space around that line stays clear.
import { journeyPoint, ANCHORS } from '../core/path.js';
import { packetAt } from '../core/packet.js';

const PI = Math.PI;
const rgb = (hex, k = 1) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2) * k);

export const LOOKS = [
  { bg: '020206', haze: '0c0718', key: 'ffffff', rim: '6a86a0', accent: '3fe8ff', density: 0.05 },
  { bg: '000301', haze: '03190b', key: 'a8ffc0', rim: '39ff7a', accent: '39ff7a', density: 0.042 },
  { bg: '030305', haze: '1d1206', key: 'ffe0b0', rim: 'ffb04a', accent: 'ffb04a', density: 0.018 },
  { bg: '010407', haze: '05202c', key: 'bfe4ff', rim: '29c7ff', accent: '29c7ff', density: 0.034 },
  { bg: '050001', haze: '1c0306', key: 'ffc0c0', rim: 'ff2d4a', accent: 'ff4058', density: 0.026 },
  { bg: '010102', haze: '0a0b10', key: 'c8d4ff', rim: '8ea2ff', accent: 'ffd9a0', density: 0.012 },
  { bg: '040203', haze: '1a080b', key: 'ffffff', rim: 'ff6a5a', accent: 'ff5a4a', density: 0.032 },
  { bg: '01030a', haze: '0a1a3a', key: 'b8ccff', rim: '5aa0ff', accent: '4fd0ff', density: 0.015 },
  { bg: '020208', haze: '120a2a', key: 'd8d0ff', rim: '9a7bff', accent: '34f0c8', density: 0.03 },
  { bg: '010208', haze: '0b1024', key: 'ffffff', rim: 'bcd8ff', accent: 'cfe6ff', density: 0.02 },
];

// One colour per era, used by the line of light that closes the journey.
export const ERA_COLORS = ['3fe8ff', '39ff7a', 'ffb04a', '29c7ff', 'ff4058', 'ffd9a0', 'ff6a5a', '4fa8ff', '9a7bff', 'ffffff'];

function tape(f) {
  const bytes = packetAt(0).bytes;
  const bit = (i) => (bytes[Math.floor(i / 8) % bytes.length] >> (7 - (i % 8))) & 1;
  const red = rgb('d8101c'), cyan = rgb('12c8d8'), blue = rgb('1830e0'), yellow = rgb('e0d010');
  for (let ring = 0; ring < 52; ring++) {
    const z = 17 - ring * 1.25;
    // Pilot tone near the start (red and cyan); further on, one ring per real bit (blue and yellow).
    const data = z < -7;
    const c = data ? (bit(ring - 20) ? yellow : blue) : (Math.floor(ring / 3) % 2 ? cyan : red);
    const w = 6.8, h = 4.6;
    for (let k = 0; k < 50; k++) {
      // 15 blocks on top and bottom, 10 on each side: fat square pixels.
      let p, s;
      if (k < 30) {
        const top = k < 15;
        p = [-w + ((k % 15) + 0.5) * (2 * w / 15), top ? h : -h, z];
        s = [2 * w / 15 - 0.09, 0.22, data && !bit(ring - 20) ? 0.45 : 0.86];
      } else {
        const left = k < 40;
        p = [left ? -w : w, -h + ((k % 10) + 0.5) * (2 * h / 10), z];
        s = [0.22, 2 * h / 10 - 0.09, data && !bit(ring - 20) ? 0.45 : 0.86];
      }
      const k2 = 0.13 * (1 - 0.55 * Math.min(1, Math.max(0, (8 - z) / 45)));
      f.add(p, s, [c[0] * k2, c[1] * k2, c[2] * k2], 0.65);
    }
  }
}

function mainframe(f) {
  const body = rgb('0f2a18'), lamp = rgb('39ff7a'), amber = rgb('ffb000'), reel = rgb('5fd890');
  const r = f.rand;
  for (const side of [-1, 1]) {
    for (let c = 0; c < 13; c++) {
      const z = 9 - c * 3.5;
      const x = side * (5.4 + (c % 2) * 0.25);
      const reels = c % 2 === (side > 0 ? 0 : 1);
      const rows = reels ? 5 : 10;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < 8; col++) {
          f.add([x, -3.6 + row * 0.62, z + col * 0.345 - 1.2], [1.1, 0.58, 0.31], body, 0.02);
        }
      }
      if (reels) {
        for (const dz of [-0.66, 0.66]) {
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * PI * 2;
            f.add([x - side * 0.5, 0.95 + Math.sin(a) * 0.6, z + Math.cos(a) * 0.6], [0.09, 0.07, 0.15], reel, 0.25, [1, 0, 0, -a - PI / 2]);
          }
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * PI * 2;
            f.add([x - side * 0.5, 0.95 + Math.sin(a) * 0.27, z + dz * 0 + Math.cos(a) * 0.27], [0.06, 0.06, 0.4], reel, 0.12, [1, 0, 0, -a]);
          }
        }
        f.add([x, 0.95, z], [0.85, 2.0, 2.75], body, 0);
      }
      for (let k = 0; k < 14; k++) {
        const c2 = r() < 0.12 ? amber : lamp;
        f.add([x - side * 0.58, -3.4 + Math.floor(r() * rows) * 0.62, z + r() * 2.4 - 1.2], [0.05, 0.07, 0.09], c2, 1.6);
      }
    }
  }
}

function river(f) {
  const r = f.rand;
  const mail = rgb('ffb04a'), white = rgb('ffe8c8'), spam = rgb('ff2438');
  for (let i = 0; i < 2600; i++) {
    const z = r() * 80 - 56;
    const lane = (r() + r() + r() - 1.5) / 1.5;
    const x = 3 * Math.sin(z * 0.09) + lane * 11;
    const high = r() < 0.035;
    const y = high ? (r() - 0.35) * 6 + (Math.abs(x) < 4 ? -5 : 0) : -3.3 - r() * 0.9 + Math.abs(lane) * 0.9;
    const junk = r() < 0.27;
    const c = junk ? spam : r() < 0.12 ? white : mail;
    const k = 0.5 + r() * 0.6;
    f.add([x, y, z], [0.62 * k, 0.045, 0.42 * k], [c[0] * 0.14, c[1] * 0.14, c[2] * 0.14], r() < 0.07 ? 1.4 : 0.12, (r() - 0.5) * 0.9);
  }
}

function aisle(f) {
  const r = f.rand;
  const unit = rgb('16222c'), green = rgb('30ff80'), cyan = rgb('29c7ff'), yellow = rgb('ffc930');
  for (const side of [-1, 1]) {
    for (let k = 0; k < 16; k++) {
      const z = 9 - k * 2.9;
      const x = side * 4.9;
      for (let u = 0; u < 26; u++) {
        f.add([x, -3.7 + u * 0.27, z], [1.2, 0.22, 2.3], unit, 0.01);
      }
      for (let l = 0; l < 46; l++) {
        const u = Math.floor(r() * 26);
        const c = r() < 0.72 ? green : r() < 0.6 ? cyan : yellow;
        f.add([x - side * 0.62, -3.7 + u * 0.27, z - 1 + Math.floor(r() * 18) * 0.11], [0.03, 0.05, 0.055], c, 1.7);
      }
    }
  }
  // Fibre overhead: a few bundles that sag between trays.
  const bundles = [[-3.2, cyan], [-2.6, yellow], [2.4, cyan], [3.1, cyan]];
  bundles.forEach(([x, c], b) => {
    for (let i = 0; i < 74; i++) {
      const z = 10 - i * 0.68;
      const y = 3.6 + b * 0.18 - Math.abs(Math.sin((z + b * 2) * 0.42)) * 0.5;
      const slope = Math.cos((z + b * 2) * 0.42) * 0.2 * Math.sign(Math.sin((z + b * 2) * 0.42));
      f.add([x, y, z], [0.035, 0.035, 0.7], c, 0.55, [1, 0, 0, slope]);
    }
  });
}

function laser(f) {
  const red = rgb('ff1f3a'), deep = rgb('8a0c1c'), r = f.rand;
  // A curved wall behind the packet: uneven beams, so it has depth and rhythm.
  for (let i = 0; i < 54; i++) {
    const a = (i / 53 - 0.5) * 2.5;
    const radius = 15 + (i % 3) * 1.1;
    const x = Math.sin(a) * radius, z = 5 - Math.cos(a) * radius;
    const top = 3 + r() * 6.5;
    const bright = i % 7 === 3;
    for (let k = 0; k < 24; k++) {
      f.add([x, -7 + (k + 0.5) * ((top + 7) / 24), z], [bright ? 0.05 : 0.022, (top + 7) / 24, bright ? 0.05 : 0.022], bright ? red : deep, bright ? 1.3 : 0.7);
    }
    f.add([x, -7.1, z], [0.34, 0.2, 0.34], rgb('3a0c14'), 0.6);
  }
  // Two scanners fan their beams across the space behind it.
  for (const side of [-1, 1]) {
    const from = [side * 11, -7, -6];
    for (let ray = 0; ray < 11; ray++) {
      const to = [-side * (6 - ray * 1.5), 7.5 - ray * 0.25, -10];
      const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
      const len = Math.hypot(...d);
      const u = d.map((v) => v / len);
      // turn the box's z axis onto the ray
      const axis = [-u[1], u[0], 0];
      const al = Math.hypot(axis[0], axis[1]) || 1;
      const turn = [axis[0] / al, axis[1] / al, 0, Math.acos(u[2])];
      for (let k = 0; k < 30; k++) {
        const s = (k + 0.5) / 30;
        f.add([from[0] + d[0] * s, from[1] + d[1] * s, from[2] + d[2] * s], [0.014, 0.014, len / 30], red, 0.85 * (1 - s * 0.6), turn);
      }
    }
  }
  // The reading ring that travels up and down over the packet.
  for (let ring = 0; ring < 2; ring++) {
    for (let k = 0; k < 150; k++) {
      const a = (k / 150) * PI * 2;
      const rad = 2.5 + ring * 0.55;
      f.add([Math.sin(a) * rad, 0, Math.cos(a) * rad], [ring ? 0.05 : 0.11, 0.018, 0.018], red, ring ? 0.6 : 2.2, a);
    }
  }
}

function monolith(f) {
  const r = f.rand;
  const stone = rgb('465270', 0.85), light = rgb('ffc478');
  const S = 1.75, yaw = 0.42, centre = [0, 6, -24];
  const place = (x, y, z) => [centre[0] + x * Math.cos(yaw) + z * Math.sin(yaw), centre[1] + y, centre[2] - x * Math.sin(yaw) + z * Math.cos(yaw)];
  // The block itself: 12 x 18 x 10 stones, set so close it reads as one mass.
  for (let ix = 0; ix < 12; ix++) {
    for (let iy = 0; iy < 18; iy++) {
      for (let iz = 0; iz < 10; iz++) {
        const k = 0.85 + r() * 0.3;
        f.add(place((ix - 5.5) * S, (iy - 8.5) * S, (iz - 4.5) * S), [S - 0.008, S - 0.008, S - 0.008], [stone[0] * k, stone[1] * k, stone[2] * k], 0, yaw);
      }
    }
  }
  // Light leaking through its fractures, on the face towards the packet.
  const face = 5 * S + 0.02;
  const crack = (x, y, angle, steps, width) => {
    for (let i = 0; i < steps; i++) {
      angle += (r() - 0.5) * 1.1;
      const len = 0.45 + r() * 0.52;
      const nx = x + Math.cos(angle) * len, ny = y + Math.sin(angle) * len;
      if (Math.abs(nx) > 6 * S || Math.abs(ny) > 9 * S) return;
      const w = width * (1 - (i / steps) * 0.75);
      const q = [0, 0, 1, Math.atan2(ny - y, nx - x)];
      const half = Math.sin(yaw / 2), ch = Math.cos(yaw / 2), ha = Math.sin(q[3] / 2), ca = Math.cos(q[3] / 2);
      // yaw of the face, then the crack's angle on it
      const quat = [half * ha, half * ca, ch * ha, ch * ca];
      const full = 2 * Math.acos(quat[3]);
      const s = Math.sin(full / 2) || 1;
      f.add(place((x + nx) / 2, (y + ny) / 2, face), [len * 1.08, w, 0.02], light, 2.6 * (1 - i / steps) + 0.3, [quat[0] / s, quat[1] / s, quat[2] / s, full]);
      x = nx; y = ny;
    }
  };
  crack(0.6, -3.5, 1.7, 34, 0.15);
  crack(0.6, -3.5, -1.45, 26, 0.15);
  crack(1.2, 0.0, 0.35, 14, 0.07);
  crack(0.1, -2.0, 3.0, 16, 0.07);
  crack(0.5, -8.0, -0.3, 12, 0.06);
  crack(0.9, 6.0, 2.6, 10, 0.05);
}

function layers(f) {
  const r = f.rand;
  const tones = [rgb('4a0c12'), rgb('8c161c'), rgb('2c2226'), rgb('b8b0b0', 0.45)];
  // Image layers: flat square slabs with a hole the packet fits through, one above another.
  [-5.4, -4.1, -2.9, -1.9, 2.6, 3.9, 5.2].forEach((y, l) => {
    const tone = tones[[0, 1, 2, 1, 0, 2, 3][l]];
    const base = 3.3 + (l % 3) * 0.35;
    for (let row = 0; row < 3; row++) {
      const half = base + row * 0.56;
      const step = (half * 2) / 30;
      for (let side = 0; side < 4; side++) {
        for (let k = 0; k < 30; k++) {
          const a = -half + k * step + step / 2;
          const p = [[a, half], [half, -a], [-a, -half], [-half, a]][side];
          const port = r() < 0.035;
          f.add([p[0], y, p[1] - 0.6], [side % 2 ? 0.55 : step - 0.015, 0.12, side % 2 ? step - 0.015 : 0.55],
            port ? rgb('ffb4a0') : tone, port ? 0.8 : row === 0 ? 0.3 : 0.01);
        }
      }
    }
  });
}

function city(f) {
  const r = f.rand;
  const concrete = rgb('121c34'), beacon = rgb('4fd0ff');
  for (let ix = 0; ix < 17; ix++) {
    for (let iz = 0; iz < 16; iz++) {
      const x = (ix - 8) * 3.1 + (r() - 0.5) * 0.9;
      const z = 14 - iz * 3.9 + (r() - 0.5) * 1.2;
      let h = 0.8 + Math.pow(r(), 2.2) * 7.5;
      if (Math.abs(x) < 4.5 && z > -9) h = Math.min(h, 3.6);
      if (z > 2) h = Math.min(h, 2.4);
      const w = 1.4 + r() * 1.2;
      const floors = 9;
      for (let k = 0; k < floors; k++) {
        const taper = k > 6 && h > 4 ? 0.7 : 1;
        f.add([x, -7 + (k + 0.5) * (h / floors), z], [w * taper, h / floors - 0.015, w * taper], concrete, 0.02);
      }
      if (h > 4 && r() < 0.5) f.add([x, -7 + h + 0.25, z], [0.06, 0.5, 0.06], beacon, 2.2);
    }
  }
}

function fleet(f) {
  const r = f.rand;
  const teal = rgb('34f0c8'), violet = rgb('8a6bff');
  const lanes = [-2.6, -1.35, 0, 1.35, 2.6];
  lanes.forEach((lane, j) => {
    const c = j % 2 ? violet : teal;
    const at = (z) => lane * (1.3 + Math.max(0, -z) * 0.2);
    for (let i = 0; i < 16; i++) {
      // The other packets: small glass cubes of the same family.
      const z = 10 - i * 3.4 - r() * 1.5;
      f.add([at(z), -2.3, z], [0.36, 0.36, 0.36], [c[0] * 0.12, c[1] * 0.12, c[2] * 0.12], 0.6, (r() - 0.5) * 0.5);
      f.add([at(z), -2.3, z], [0.13, 0.13, 0.13], c, 2.4);
    }
    for (let i = 0; i < 488; i++) {
      const z = 12 - r() * 56;
      const off = (r() < 0.5 ? -1 : 1) * 0.28;
      f.add([at(z) + off * (1 + Math.max(0, -z) * 0.04), -2.55 - r() * 0.05, z], [0.025, 0.025, 0.2 + r() * 0.5], c, 0.35);
    }
  });
}

function line(f, ctx) {
  const r = f.rand;
  const o = ANCHORS[9];
  const teal = rgb('34f0c8'), violet = rgb('8a6bff');
  // The line of forty years. Near the arrival it is still five strands, braiding into one.
  for (let i = 0; i < 2600; i++) {
    const near = i < 1100;
    const s = near ? 9 - ((i + 0.5) / 1100) * 1.1 : ((i - 1100) / 1500) * 7.9;
    const p = journeyPoint(s, ctx.vertical);
    const q = journeyPoint(Math.min(9, s + 0.01), ctx.vertical);
    const back = journeyPoint(Math.max(0, s - 0.01), ctx.vertical);
    const dir = [q[0] - back[0], q[1] - back[1]];
    const len = Math.hypot(...dir) || 1;
    const angle = Math.atan2(dir[1], dir[0]);
    const side = [-dir[1] / len, dir[0] / len];
    const dist = (9 - s) * 45;
    const strand = i % 5;
    const radius = near ? 3.4 * Math.min(1, Math.max(0, (dist - 1) / 18)) : 3 + r() * 4;
    const ph = strand * 1.2566 + dist * 0.3;
    const c = near ? (strand % 2 ? violet : teal) : rgb(ERA_COLORS[Math.round(s)]);
    const off = Math.cos(ph) * radius;
    const size = near ? [1.0, 0.07, 0.07] : [1.2 + r() * 1.6, 0.3, 0.3];
    f.add([p[0] - o[0] + side[0] * off, p[1] - o[1] + side[1] * off, p[2] - o[2] + Math.sin(ph) * radius * (near ? 1 : 0.3)],
      size, c, near ? 0.75 : 0.9, [0, 0, 1, angle]);
  }
}

const builders = [
  ['tape', 'tape', tape], ['mainframe', 'blink', mainframe], ['river', 'river', river], ['aisle', 'blink', aisle],
  ['laser', 'laser', laser], ['monolith', 'crack', monolith], ['layers', 'orbit', layers], ['city', 'windows', city],
  ['fleet', 'lanes', fleet], ['line', 'pulse', line],
];
export const WORLDS = Object.fromEntries(builders.map(([name, motion, build], i) => [name, { motion, build, look: LOOKS[i] }]));
