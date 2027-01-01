// The five lanes this stage receives are 2600 boxes. This moves those very boxes: as the
// lanes they are while the stage lasts, then closed up into five solid rails that twist
// round one another and end exactly on the strands of the next world's line. Drawn with a
// second shared-matter mesh, so nothing changes in look when it takes over or hands back.
import { makeForm, MATTER } from '../core/form.js';
import { rng, clamp, lerp, smooth, ease } from '../core/math.js';
import { ANCHORS } from '../core/path.js';
import { WORLDS } from './worlds.js';
import { LANE, DEPART } from './09-fleet.layout.js';

export const TAKE = 1.6; // seconds into the stage when these pieces stand in for the shared ones
export const ARRIVED = 16.6; // and when they are the next world's line
const TIERS = [Math.round(MATTER * 0.55), Math.round(MATTER * 0.8), MATTER]; // the engine's quality cuts

export function worldForm(name, index, ctx = {}) {
  const world = WORLDS[name];
  const form = makeForm(ANCHORS[index], world.motion, 100 + index);
  world.build(form, ctx);
  return form.finish();
}

const wrap = (v, n) => v - n * Math.floor(v / n);

// from: the fleet form received; to: the line form it must become.
export function createBraid(from, to) {
  const r = rng(424242);
  const speed = new Float32Array(MATTER); // the shared matter's own per-instance seed (z)
  for (let i = 0; i < MATTER; i++) { r(); r(); speed[i] = 1.6 + r() * 0.3; r(); }

  const A = from.origin, B = to.origin;
  // where each received box is in its lane
  const src = [];
  for (let i = 0; i < MATTER; i++) {
    const x = from.pos[i * 3] - A[0], z = from.pos[i * 3 + 2] - A[2];
    const at = x / (1.3 + Math.max(0, -z) * 0.2);
    let lane = 0;
    for (let n = 1; n < 5; n++) if (Math.abs(LANE[n] - at) < Math.abs(LANE[lane] - at)) lane = n;
    src.push({ i, lane, x: at, y: from.pos[i * 3 + 1] - A[1], z, packet: from.scale[i * 3] > 0.1 });
  }
  // the line's own axis where it arrives, and where each of its boxes sits about it
  const tall = Math.abs(to.pos.reduce((a, v, k) => (k % 3 === 1 ? a + (v - B[1]) : a), 0))
    > Math.abs(to.pos.reduce((a, v, k) => (k % 3 === 0 ? a + (v - B[0]) : a), 0));
  const dst = [];
  for (let i = 0; i < MATTER; i++) {
    const p = [to.pos[i * 3] - B[0], to.pos[i * 3 + 1] - B[1], to.pos[i * 3 + 2] - B[2]];
    const near = Math.abs(to.scale[i * 3] - 1.0) < 1e-4 && Math.abs(to.scale[i * 3 + 1] - 0.07) < 1e-4;
    dst.push({ i, p, near, d: Math.hypot(p[0], p[1]) });
  }
  // axis: towards the part of the near strands furthest from the arrival
  const far = dst.filter((t) => t.near && t.d > 20);
  const mean = [0, 1].map((k) => far.reduce((a, t) => a + t.p[k], 0) / Math.max(1, far.length));
  const len = Math.hypot(...mean) || 1;
  const axis = far.length ? [mean[0] / len, mean[1] / len] : (tall ? [0, -1] : [-1, 0]);
  for (const t of dst) {
    t.along = t.p[0] * axis[0] + t.p[1] * axis[1];
    const side = -t.p[0] * axis[1] + t.p[1] * axis[0];
    t.radius = Math.hypot(side, t.p[2]);
    t.angle = Math.atan2(t.p[2], side);
    const strand = wrap(Math.round((t.angle - t.along * 0.3) / 1.2566), 5);
    t.strand = strand;
  }

  // Pair them inside each quality tier, so that a lighter draw keeps the same boxes;
  // strand j takes from lane j, nearest the packet to nearest the arrival.
  const order = new Array(MATTER); // order[target index] = source
  let start = 0;
  for (const end of TIERS) {
    const sources = src.slice(start, end);
    const targets = dst.slice(start, end);
    const spare = [], open = [];
    for (let lane = 0; lane < 5; lane++) {
      const s = sources.filter((v) => v.lane === lane).sort((a, b) => b.z - a.z);
      const t = targets.filter((v) => v.near && v.strand === lane).sort((a, b) => a.along - b.along);
      const n = Math.min(s.length, t.length);
      // spread the lane's boxes along the whole strand
      for (let k = 0; k < n; k++) order[t[k].i] = s[Math.floor((k * s.length) / n)];
      const used = new Set(t.slice(0, n).map((v) => order[v.i]));
      spare.push(...s.filter((v) => !used.has(v)));
      open.push(...t.slice(n));
    }
    open.push(...targets.filter((v) => !v.near));
    open.forEach((t, k) => { order[t.i] = spare[k]; });
    start = end;
  }

  // along each strand, which boxes carry the rope on its way: one in four, end to end
  for (let strand = 0; strand < 5; strand++) {
    dst.filter((t) => t.near && t.strand === strand).sort((a, b) => a.along - b.along).forEach((t, n) => { t.carries = n % 4 === 0; });
  }

  const form = {
    pos: new Float32Array(MATTER * 3), scale: new Float32Array(MATTER * 3), quat: new Float32Array(MATTER * 4),
    color: new Float32Array(MATTER * 4), motion: 0, origin: A.slice(),
  };
  // a box laid along the way ahead with its long side on x, as the next world's boxes have it
  const ahead = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];

  // u: seconds into this stage; time: the clock the shared matter runs on; head: where the
  // packet is, relative to the anchor it left; dim: how quiet the lanes are (0..1).
  function update({ u, time, head, dim = 1, calm = false, under = 0 }) {
    // the traffic slows while the ensemble plays: less of it moves under what matters
    const flow = time - (calm ? 0.3 : 1) * 0.72 * Math.max(0, u - TAKE);
    const close = smooth(DEPART + 0.1, DEPART + 1.1, u); // dashes close up into rails
    const twist = smooth(DEPART + 0.5, DEPART + 1.9, u); // which leave the ground and wind round one another
    // seen from the side, not down its length: it lies over towards the line's own way early
    const swing = ease(clamp((u - DEPART - 0.15) / 1.9));
    const settle = smooth(DEPART + 2.6, ARRIVED - 0.4, u); // onto the exact line
    const ride = ease(clamp((u - DEPART - 0.4) / 1.8)); // carried along with the packet
    const packets = 1 - smooth(1.9, 3.1, u); // the small cubes of the lanes sink into them
    const roll = (1 - settle) * (calm ? 0.1 : 0.25);
    // the axis turns from straight ahead (-z) round to the side the line leaves by
    const ax = axis[0] * Math.sin(swing * Math.PI / 2), ay = axis[1] * Math.sin(swing * Math.PI / 2), az = -Math.cos(swing * Math.PI / 2);
    const al = Math.hypot(ax, ay, az);
    const a = [ax / al, ay / al, az / al];
    const sx = -axis[1], sy = axis[0]; // across, in the plane of the screen
    const depth = [sy * a[2], -sx * a[2], sx * a[1] - sy * a[0]]; // side x axis
    const dl = Math.hypot(...depth) || 1;
    // the corner between the two worlds, followed as the packet goes
    const carry = [0, 1, 2].map((k) => lerp(head[k], B[k] - A[k], settle));
    const wide = 1 + 0.55 * twist * (1 - settle); // and as thick as a rope while it winds

    for (const t of dst) {
      const i = t.i;
      const s = order[i];
      const j = s.i;
      // ---- in its lane, as the shared matter would draw it ----
      const run = 12 - s.z + flow * speed[j];
      let z = 12 - wrap(run, 56);
      const fade = smooth(-44, -34, z) * (1 - smooth(6, 12, z));
      const will = 1.3 + Math.max(0, -z) * 0.2;
      let x = s.x * will, y = s.y;
      let sX = from.scale[j * 3] * fade, sY = from.scale[j * 3 + 1] * fade, sZ = from.scale[j * 3 + 2] * fade;
      if (s.packet) { sX *= packets; sY *= packets * packets; sZ *= packets; }
      let cr = from.color[j * 4] * dim, cg = from.color[j * 4 + 1] * dim, cb = from.color[j * 4 + 2] * dim;
      let glow = from.color[j * 4 + 3];
      let q = [from.quat[j * 4], from.quat[j * 4 + 1], from.quat[j * 4 + 2], from.quat[j * 4 + 3]];

      if (close > 0) {
        // the same box, told the other way round: long on x and turned a quarter, so that it
        // lines up with what it will become without ever going stubby on the way
        q = ahead;
        const long = sZ;
        sZ = sX;
        sX = long;
        // ---- closed up: every box has its own stretch of a rail ----
        const along = Math.max(0, t.along);
        const lane = LANE[s.lane] * (1.3 + Math.min(along, 40) * 0.2);
        const k = close;
        x = lerp(x, lane, k);
        y = lerp(y, -2.3, k);
        z = lerp(z, -along, k);
        const w = t.near ? 0.09 : 0;
        sX = lerp(sX, t.near ? 1.05 : 0, k); sY = lerp(sY, w, k); sZ = lerp(sZ, w, k);
        const lit = s.lane % 2 ? [0.25, 0.15, 1.0] : [0.035, 0.87, 0.58];
        cr = lerp(cr, lit[0], k); cg = lerp(cg, lit[1], k); cb = lerp(cb, lit[2], k);
        glow = lerp(glow, 0.55, k);
      }
      // boxes laid over one another shimmer as they move: a few carry the rail until it is still
      if (t.near && !t.carries) {
        const thin = smooth(0.2, 0.9, close) * (1 - smooth(0.6, 1, settle));
        sX *= 1 - thin; sY *= 1 - thin; sZ *= 1 - thin;
      }
      // dim while they slide into place: hundreds of edges in motion would fizz
      if (close > 0 && close < 1) { const hush = 1 - 0.55 * Math.sin(Math.PI * close); cr *= hush; cg *= hush; cb *= hush; glow *= hush; }
      if (twist > 0) {
        // ---- round one another, about the way ahead ----
        const along = Math.max(0, t.along);
        const ph = t.angle + roll * (1 - along / 60);
        const radius = t.radius * lerp(1, 0.8, 1 - settle) * (1 + 0.15 * (1 - settle));
        const c = Math.cos(ph) * radius, d = Math.sin(ph) * radius;
        const bx = carry[0] + a[0] * along + sx * c + (depth[0] / dl) * d;
        const by = carry[1] + a[1] * along + sy * c + (depth[1] / dl) * d;
        const bz = carry[2] + a[2] * along + (depth[2] / dl) * d;
        // (far boxes have no rail: they wait out of sight until the line is whole)
        const k = t.near ? ease(clamp(twist * 1.5 - (along / 50) * 0.5)) : 0;
        sX *= lerp(1, wide, k); sY *= lerp(1, wide, k);
        x = lerp(x + head[0] * ride * t.near, bx, k);
        y = lerp(y + head[1] * ride * t.near, by, k);
        z = lerp(z + head[2] * ride * t.near, bz, k);
        // turn the long side onto the axis (either end will do: a box has two the same)
        // each box keeps lying along its rail until it is nearly on the rope
        const turned = smooth(0.55, 1, k);
        const onto = [0, a[2], -a[1], 1 - a[0]];
        const ol = Math.hypot(...onto) || 1;
        const sign = onto[1] * ahead[1] + onto[3] * ahead[3] < 0 ? -1 : 1;
        const m = ahead.map((v, n) => lerp(v, (onto[n] / ol) * sign, turned));
        const ml = Math.hypot(...m) || 1;
        q = m.map((v) => v / ml);
        if (t.near) glow = lerp(glow, to.color[i * 4 + 3], settle);
      } else if (close > 0) {
        x += head[0] * ride; y += head[1] * ride; z += head[2] * ride;
      }
      // ---- the last stretch: exactly the next world's boxes ----
      const last = t.near ? settle : smooth(ARRIVED - 0.5, ARRIVED - 0.05, u);
      if (last > 0) {
        if (t.near) {
          x = lerp(x, B[0] - A[0] + t.p[0], last);
          y = lerp(y, B[1] - A[1] + t.p[1], last);
          z = lerp(z, B[2] - A[2] + t.p[2], last);
        } else {
          // out of sight of that shot: they are simply there
          x = B[0] - A[0] + t.p[0]; y = B[1] - A[1] + t.p[1]; z = B[2] - A[2] + t.p[2];
        }
        const k = t.near ? last : 1;
        const grow = t.near ? 1 : last;
        sX = lerp(sX, to.scale[i * 3] * grow, k); sY = lerp(sY, to.scale[i * 3 + 1] * grow, k); sZ = lerp(sZ, to.scale[i * 3 + 2] * grow, k);
        cr = lerp(cr, to.color[i * 4], k); cg = lerp(cg, to.color[i * 4 + 1], k); cb = lerp(cb, to.color[i * 4 + 2], k);
        glow = lerp(glow, to.color[i * 4 + 3], k);
        const want = [to.quat[i * 4], to.quat[i * 4 + 1], to.quat[i * 4 + 2], to.quat[i * 4 + 3]];
        const sign = q[0] * want[0] + q[1] * want[1] + q[2] * want[2] + q[3] * want[3] < 0 ? -1 : 1;
        const m = q.map((v, n) => lerp(v, want[n] * sign, k));
        const ml = Math.hypot(...m) || 1;
        q = m.map((v) => v / ml);
      }
      // contained while they fill the frame on their way
      if (t.near && twist > 0) { const hold = 1 - 0.7 * Math.max(twist, close) * (1 - smooth(0.35, 1, settle)); cr *= hold; cg *= hold; cb *= hold; glow *= hold; }
      // under the rope the boxes are put away: dark over it they read as dashes, lit they flickered
      if (under > 0) { const thin = 1 - under * (1 - smooth(0.45, 1, settle)) * smooth(DEPART + 0.6, DEPART + 1.3, u); sX *= thin; sY *= thin; sZ *= thin; }
      // the pulse the next world runs along its line, taken on as these become it
      if (swing > 0) {
        const pz = z + A[2];
        const v = pz * 0.006 + time * 0.16;
        glow *= lerp(1, 0.55 + 2.2 * Math.pow(v - Math.floor(v), 10), settle);
      }
      form.pos[i * 3] = x + A[0]; form.pos[i * 3 + 1] = y + A[1]; form.pos[i * 3 + 2] = z + A[2];
      form.scale[i * 3] = sX; form.scale[i * 3 + 1] = sY; form.scale[i * 3 + 2] = sZ;
      form.quat[i * 4] = q[0]; form.quat[i * 4 + 1] = q[1]; form.quat[i * 4 + 2] = q[2]; form.quat[i * 4 + 3] = q[3];
      form.color[i * 4] = cr; form.color[i * 4 + 1] = cg; form.color[i * 4 + 2] = cb; form.color[i * 4 + 3] = glow;
    }
    return form;
  }
  // The five strands as lines of points, for the rope of light drawn over them: each point is
  // the middle of the boxes of one stretch. Relative to the anchor, nearest the packet first.
  const STEPS = 48, REACH = 50;
  const bins = Array.from({ length: 5 }, () => Array.from({ length: STEPS }, () => []));
  for (const t of dst) {
    if (t.near && t.along >= -0.5 && t.along < REACH) bins[t.strand][Math.max(0, Math.floor((t.along / REACH) * STEPS))].push(t.i);
  }
  function strands() {
    return bins.map((strand) => {
      let line = strand.map((list) => list.length ? [0, 1, 2].map((k) => list.reduce((a, i) => a + form.pos[i * 3 + k] - A[k], 0) / list.length) : null);
      // empty stretches take their neighbour's point
      let last = line.find((p) => p) ?? [0, 0, 0];
      line = line.map((p) => (last = p ?? last));
      for (let pass = 0; pass < 6; pass++) {
        line = line.map((p, n) => p.map((v, k) => (line[Math.max(0, n - 1)][k] + 2 * v + line[Math.min(STEPS - 1, n + 1)][k]) / 4));
      }
      return line;
    });
  }
  return { form, update, strands, order, axis };
}
