// The envelopes of stage 3: where each one is in the river at any instant, and what it
// becomes when the river leaves for the datacentre. poseAt() mirrors the vertex shader in
// 03-valnera.art.js, so that the matter of the arrival lands exactly where they are.
import { rng, clamp, smooth } from '../core/math.js';
import { makeForm } from '../core/form.js';
import { ANCHORS } from '../core/path.js';
import { WORLDS } from './worlds.js';
import { GATE_Z, WATER } from './03-valnera.plan.js';

export const COUNT = 7000;
export const HOMED = 2600; // as many as the boxes of the next world
export const LENGTH = 82;
export const HEAD = 32; // the river enters here and leaves LENGTH further on
export const SIZE = [1.05, 0.035, 0.68];
export const FLOW = 0.9; // metres per second of the slowest lane

const PAPER = [0.55, 0.36, 0.17];
const JUNK = [0.55, 0.04, 0.07];

// kind: 0 a letter face up, 1 face down, 2 junk. cell: its drawing in the atlas.
export function envelopes(count = COUNT) {
  const r = rng(3003);
  const river = new Float32Array(count * 4); // lane, z, height in the pile, speed
  const look = new Float32Array(count * 4); // atlas cell, kind, size, phase
  const tilt = new Float32Array(count * 3); // yaw, pitch, roll
  for (let i = 0; i < count; i++) {
    const spread = r() < 0.62 ? (r() + r() - 1) * 8 : (r() * 2 - 1) * 17;
    const centre = 1 - Math.min(1, Math.abs(spread) / 17);
    river.set([spread, HEAD - r() * LENGTH, (r() - 0.5) * 0.55 + centre * 0.14, FLOW * (0.75 + centre * 0.75 + r() * 0.12)], i * 4);
    const junk = r() < 0.2;
    const back = !junk && r() < 0.22;
    const cell = junk ? 12 + Math.floor(r() * 8) : back ? 8 + Math.floor(r() * 4) : Math.floor(r() * 8);
    look.set([cell, junk ? 2 : back ? 1 : 0, 0.7 + r() * 0.5, r() * Math.PI * 2], i * 4);
    tilt.set([(r() - 0.5) * 2.3, (r() - 0.5) * 0.32, (r() - 0.5) * 0.32], i * 3);
  }
  return { count, river, look, tilt };
}

const mod = (a, n) => ((a % n) + n) % n;

// Where envelope i is at river time t. diverted: how far your arch's traffic has moved
// next door; cube: where the packet is, which the river parts around.
export function poseAt(set, i, t, { diverted = 0, cube = null } = {}) {
  const [lane, z0, layer, speed] = set.river.subarray(i * 4, i * 4 + 4);
  const phase = set.look[i * 4 + 3];
  const z = HEAD - mod(HEAD - z0 + speed * t, LENGTH);
  let x = lane + 2 * (Math.sin(z * 0.07 + 1.3) - Math.sin(GATE_Z * 0.07 + 1.3));
  const arch = 8 * Math.floor(lane / 8 + 0.5);
  const off = lane - arch;
  const funnel = 1 - smooth(0.6, 10, Math.abs(z - GATE_Z));
  let through = arch + off * 0.56;
  if (arch === 0) {
    const next = (lane < 0 ? -8 : 8) + off * 0.56;
    through += (next - through) * diverted * smooth(GATE_Z - 0.2, GATE_Z + 0.9, z);
  }
  x += (through - x) * funnel;
  let y = WATER + layer + 0.3 * Math.sin(z * 0.55 + t * 1.5 + x * 0.35) + 0.18 * Math.sin(x * 0.85 - t * 1.1 + z * 0.23)
    + funnel * 0.22 * Math.sin(phase * 3 + t * 2);
  let px = x, pz = z;
  if (cube) {
    const dx = x - cube[0], dz = z - cube[2];
    const d = Math.hypot(dx, dz) || 1e-3;
    const low = 1 - smooth(-0.6, 0.6, cube[1]);
    const push = 1.7 * Math.exp((-d * d) / 3.2) * low;
    px += (dx / d) * push;
    pz += (dz / d) * push;
    y += push * 0.12;
  }
  return [px, y, pz];
}

// The aisle that stage 4 stands in, box for box, relative to this scene: the envelopes
// end up as exactly that, so the hand-over shows no seam.
export function racks(index = 2, dur = 17) {
  const next = ANCHORS[index + 1];
  const form = makeForm(next, 'blink', 100 + index + 1);
  WORLDS.aisle.build(form, { index: index + 1, anchor: next.slice(), dur });
  form.finish();
  const rel = next.map((v, n) => v - ANCHORS[index][n]);
  const list = [];
  for (let k = 0; k < HOMED; k++) {
    const pos = [0, 1, 2].map((n) => form.pos[k * 3 + n] - ANCHORS[index][n]);
    const size = Array.from(form.scale.subarray(k * 3, k * 3 + 3));
    const color = Array.from(form.color.subarray(k * 4, k * 4 + 4));
    const slope = 2 * Math.atan2(form.quat[k * 4], form.quat[k * 4 + 3]);
    // the near racks fill first, each from the floor up; lights come on in their wake
    const far = clamp((rel[2] + 9 - pos[2]) / 45);
    const level = clamp((pos[1] - rel[1] + 3.7) / 7.6);
    const small = size[0] < 0.1;
    list.push({ slot: k, pos, size, color, slope, order: clamp(far * 0.7 + level * 0.24 + (small ? 0.06 : 0)) });
  }
  return list;
}

// Which envelope fills which slot: real mail only, left to left and right to right, so
// the streams do not cross. Returns one slot (or nothing) per envelope.
export function homes(set, slots, t) {
  const real = [];
  for (let i = 0; i < set.count && real.length < slots.length; i++) if (set.look[i * 4 + 1] !== 2) real.push(i);
  const x = new Map(real.map((i) => [i, poseAt(set, i, t)[0]]));
  const from = real.slice().sort((a, b) => x.get(a) - x.get(b));
  const to = [...slots].sort((a, b) => a.pos[0] - b.pos[0]);
  const home = new Array(set.count).fill(null);
  from.forEach((i, k) => { home[i] = to[k]; });
  return home;
}

// The same matter as boxes, at river time t: what the previous world pours itself into.
export function riverForm(anchor, set, t, cube) {
  const form = makeForm(anchor, 'none', 102);
  const n = Math.min(HOMED, set.count);
  for (let i = 0; i < n; i++) {
    const size = set.look[i * 4 + 2];
    const kind = set.look[i * 4 + 1];
    const c = kind === 2 ? JUNK : PAPER;
    const k = kind === 2 ? 0.22 : 0.14;
    form.add(poseAt(set, i, t, { cube }), [SIZE[0] * size, 0.045, SIZE[2] * size], [c[0] * k, c[1] * k, c[2] * k], kind === 2 ? 0.5 : 0.12, set.tilt[i * 3]);
  }
  // finish() shuffles: harmless, every box already has its own place
  return form.finish();
}
