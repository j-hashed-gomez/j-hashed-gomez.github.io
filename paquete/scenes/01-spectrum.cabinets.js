// The machine room that the walls of scene 1 are rebuilt into: the tape drives and banks with
// which scene 2 opens. The places and sizes are those of its plan (02-mainframe), repeated here
// as numbers because this scene must stand them up before that one is on screen. Everything is
// relative to where the packet rests in scene 2. No THREE here, so it can be tested.
import { rng } from '../core/math.js';

const FLOOR = -3.5;
const DRIVE = { w: 3.3, h: 8.2, d: 1.7 };
const REEL = { r: 0.73, x: 0.79, y: 6.72 };
const GIANT = 1.6;
export const DOOR = 0, REEL_KIND = 1, TILE = 2, BANK = 3;

function drives(portrait) {
  const out = [];
  const add = (x, z, yaw, s = GIANT) => out.push({ x, z, yaw, s });
  if (portrait) add(-0.9, -4.4, 0.16, 1.15);
  else add(-5.0, -2.6, 0.42, 1.15);
  const side = portrait ? 6.0 : 9.6;
  for (let k = 0; k < 5; k++) add(side + 0.4 - k * 0.7, -4.6 - k * 4.6, -0.55);
  for (let k = 0; k < 4; k++) add(-side - 2.8, -10.2 - k * 5.4, 0.55);
  add(side + 3.4, 2.2, -0.8);
  add(-side - 3.6, 0.6, 0.8);
  return out;
}

function banks(portrait) {
  const r = rng(2006);
  const side = portrait ? 12.5 : 17;
  const out = [];
  for (let k = 0; k < 8; k++) {
    for (const s of [-1, 1]) out.push({ x: s * (side + r() * 1.6), z: -2 - k * 5.4 - r() * 1.5, yaw: -s * 0.75, w: 4.4 + r(), h: 17 + r() * 6, d: 2 });
  }
  return out;
}

// `count` pieces: cabinet fronts cut in slabs, their reels, the banks behind and the tiles of
// the floor. Nearest first. `face` is where a slab lies on its cabinet's front (0..1).
export function pieces(portrait, count) {
  const out = [];
  const place = (m, x, y, z) => [m.x + Math.cos(m.yaw) * x + Math.sin(m.yaw) * z, y, m.z - Math.sin(m.yaw) * x + Math.cos(m.yaw) * z];
  for (const m of drives(portrait)) {
    const w = DRIVE.w * m.s, h = DRIVE.h * m.s, d = DRIVE.d * m.s;
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 5; j++) {
        out.push({ kind: DOOR, at: place(m, (i - 0.5) * w / 2, FLOOR + (j + 0.5) * h / 5, 0), size: [w / 2, h / 5, d], yaw: m.yaw, face: [i / 2, j / 5, 1 / 2, 1 / 5] });
      }
    }
    for (const side of [-1, 1]) {
      out.push({ kind: REEL_KIND, at: place(m, side * REEL.x * m.s, FLOOR + REEL.y * m.s, d / 2 + 0.15), size: [2 * REEL.r * m.s, 2 * REEL.r * m.s, 0.2], yaw: m.yaw, face: [0, 0, 1, 1] });
    }
  }
  for (const m of banks(portrait)) {
    for (let j = 0; j < 4; j++) out.push({ kind: BANK, at: place(m, 0, FLOOR + (j + 0.5) * m.h / 4, 0), size: [m.w, m.h / 4, m.d], yaw: m.yaw, face: [0, j / 4, 1, 1 / 4] });
  }
  for (let n = 0; out.length < count; n++) {
    const across = 10;
    out.push({ kind: TILE, at: [((n % across) - (across - 1) / 2) * 2.4, FLOOR, 8 - Math.floor(n / across) * 2.4], size: [2.25, 0.12, 2.25], yaw: 0, face: [0, 0, 1, 1] });
  }
  return out.slice(0, count).sort((a, b) => b.at[2] - a.at[2]);
}
