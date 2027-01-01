// The city's numbers: where every building, request and moment is. Pure functions only, so
// that any instant can be drawn again and the tests can run without a screen.
// Coordinates are relative to the stage's anchor; the camera looks towards -z.
import { rng, clamp, lerp, smooth } from '../core/math.js';

export const GROUND = -7;
export const FLOOR = 0.6; // height of one storey
export const PITCH = 5.2; // street to street

// ---------- moments, in seconds into the stage ----------
export const FAIL = 5.0; // the pod stops answering: its lights are cut, floor by floor
export const CUT = 0.055; // seconds between one floor going dark and the next one down
export const DROP = 6.0; // after a held beat, it falls
export const IMPACT = 6.42; // and hits
export const ALERT = 6.5; // the alarm leaves along the links to what depends on it
export const HOP = 0.55, TRAVEL = 0.45; // one link: when it starts after the last, how long it takes
export const CUE_FROM = 6.4; // the replicas can be chosen
export const AUTO = 9.8; // the client gives up by itself and retries elsewhere
export const JUMP = 0.95; // in the air
export const ALARM_SPEED = 19; // units a second, through the streets
export const HEAL_SPEED = 26;
export const DEAD_HOP = 0.6, DEAD_WAIT = 1.7, DEAD_JUMP = 0.75; // choosing the dead one again
export const REBUILD = 0.8; // after the landing, the replacement starts to rise
export const READY = 2.5; // and passes its readiness check
export const LEAVE = 14.4; // the city starts to come apart
export const SWAP = 19.45; // the next world's own matter takes over

// The decision, turned into what happens and when. value 1 the fallen pod again, 2 the
// replica on the left, 3 the one on the right.
export function story(decision) {
  const value = decision ? ([1, 2, 3].includes(decision.value) ? decision.value : 2) : 2;
  const at = decision ? Math.max(decision.at, CUE_FROM) : AUTO;
  const dead = value === 1;
  const target = value === 3 ? 3 : 2;
  const jump = dead ? at + DEAD_WAIT : at; // when it leaves for a healthy one
  const land = jump + (dead ? DEAD_JUMP : JUMP);
  return { value, at, dead, target, jump, land, by: decision?.by ?? 'auto' };
}

// ---------- the three replicas ----------
export const TRIO_Z = -10;
export function trio(portrait) {
  const dx = portrait ? 4.5 : 6.4;
  const w = portrait ? 2.7 : 3.2;
  const floors = 12;
  // 1 the one the packet was going to, in the middle; 2 left; 3 right
  return [[1, 0], [2, -dx], [3, dx]].map(([id, x]) => ({ id, x, z: TRIO_Z, w, d: w, floors, top: GROUND + floors * FLOOR }));
}
export const STUMP = 1.5; // what is left of the fallen one
// How far the top of the fallen one has come down.
export const fallen = (u) => 30 * Math.max(0, u - DROP) ** 2;
export const roofOf = (tower, u) => Math.max(GROUND + STUMP, tower.top - fallen(u));

// ---------- who depends on whom ----------
// The calls into the replica and onwards from there, as a tree: only what hangs from it goes
// dark when it falls, one link after another. Everything else keeps working.
const FAN = [7, 2, 2, 1]; // how many callers each level has
export function dependencies(list = buildings()) {
  const r = rng(8203);
  const root = { x: 0, z: TRIO_Z };
  const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // where the alarm can be seen from: the blocks round the replicas and behind them
  const open = list.map((b, i) => i).filter((i) => Math.abs(list[i].x) < 30 && list[i].z > -46 && list[i].z < 2);
  const links = [];
  const take = (from, at, hop) => {
    const out = far(at, root);
    const near = open.filter((i) => {
      const d = far(list[i], at);
      return d > 4.5 && d < (hop === 1 ? 15 : 13) && far(list[i], root) > out + (hop === 1 ? 0 : 2.5);
    });
    if (!near.length) return null;
    const i = near[Math.floor(r() * near.length)];
    open.splice(open.indexOf(i), 1);
    links.push({ from, to: i, hop });
    return i;
  };
  let level = [-1];
  FAN.forEach((n, h) => {
    const next = [];
    for (const from of level) {
      for (let k = 0; k < n; k++) {
        const to = take(from, from < 0 ? root : list[from], h + 1);
        if (to !== null) next.push(to);
      }
    }
    level = next;
  });
  return links;
}
// When the alarm reaches a level, and when it is let go again.
export const alarmAt = (hop) => ALERT + (hop - 1) * HOP + TRAVEL;
export const healAt = (hop, land) => land + 0.25 + (hop - 1) * 0.22 + 0.25;


// ---------- the city ----------
const DOWNTOWNS = [[-25, -60, 30, 15], [32, -72, 26, 17], [-44, -24, 16, 11], [42, -18, 11, 10], [-8, -98, 22, 18]];

export function buildings() {
  const r = rng(8022);
  const list = [];
  for (let k = -4; k <= 19; k++) {
    const z = -2.4 - PITCH * k;
    for (let i = -11; i <= 11; i++) {
      const x = i * PITCH;
      const [a, b, c, d, e] = [r(), r(), r(), r(), r()];
      // the plaza round the replicas and the boulevard the packet comes down
      if (Math.abs(x) <= 11 && z > -15 && z < -6) continue;
      if (i === 0 && z > -8) continue;
      let floors = 3 + Math.floor(a * a * 9);
      for (const [cx, cz, h, spread] of DOWNTOWNS) {
        const q = ((x - cx) ** 2 + (z - cz) ** 2) / (spread * spread);
        if (q < 2.5 && b < 0.72) floors += Math.floor(h * Math.exp(-q * 1.4) * (0.35 + c));
      }
      if (z > 2) floors = Math.min(floors, 3 + Math.floor(c * 2));
      else if (z > -8) floors = Math.min(floors, 5);
      // the way to the next world stays low
      if (x > -7 && x < 21 && z < -15) floors = Math.min(floors, 3 + Math.floor(d * 5));
      // low next to the replicas, so the three of them stand out
      if (Math.abs(x) < 22 && z < -15 && z > -27) floors = Math.min(floors, 4 + Math.floor(e * 4));
      const w = 2.5 + d * 1.25, depth = 2.5 + e * 1.25;
      const ox = (r() - 0.5) * (PITCH - 1.5 - w), oz = (r() - 0.5) * (PITCH - 1.5 - depth);
      list.push({ x: x + ox, z: z + oz, w, d: depth, floors, seed: r(),
        });
      r(); // (the draw the dependencies used to take, so that the city stands as it did)
    }
  }
  return list;
}

// A building is a stack of a few solid blocks: they are what it comes apart into.
const PER = 5; // storeys to a block
export function blocks(list = buildings()) {
  const out = [];
  list.forEach((b, index) => {
    for (let f = 0; f < b.floors; f += PER) {
      const n = Math.min(PER, b.floors - f);
      const slim = b.floors > 15 && f >= PER * 2 ? 0.72 : 1;
      out.push({ b: index, x: b.x, y: GROUND + (f + n / 2) * FLOOR, z: b.z, w: b.w * slim, h: n * FLOOR, d: b.d * slim,
        level: f / Math.max(PER, b.floors), top: f + n >= b.floors, kind: 0 });
    }
    // plant on the roof of some
    if (b.seed > 0.55) {
      const slim = b.floors > 15 ? 0.72 : 1;
      const h = 0.3 + (b.seed - 0.55) * 1.2;
      out.push({ b: index, x: b.x + (b.seed - 0.78) * b.w * 0.8, y: GROUND + b.floors * FLOOR + h / 2, z: b.z,
        w: b.w * slim * 0.34, h, d: b.d * slim * 0.42, level: 1, top: false, kind: 1 });
    }
  });
  return out;
}

// ---------- requests in the streets ----------
export const GAP = 1.1; // bumper to bumper
const SPEED = 9;

const length = (path) => path.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
export function along(path, s) {
  let left = Math.max(0, s);
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i];
    const l = Math.hypot(bx - ax, bz - az);
    if (left <= l || i === path.length - 1) {
      const k = clamp(left / l);
      return { x: lerp(ax, bx, k), z: lerp(az, bz, k), dx: (bx - ax) / l, dz: (bz - az) / l };
    }
    left -= l;
  }
  return null;
}

// The routes that lead to the replicas: where each one waits when its replica stops answering.
export function routes(portrait) {
  const [, b, c] = trio(portrait);
  const door = TRIO_Z + 1.75;
  return [
    { path: [[-34, -4.45], [-1.2, -4.45]], doors: [[0, door], [b.x, door], [c.x, door]], period: 0.46, phase: 0 },
    { path: [[34, -5.6], [1.2, -5.6]], doors: [[c.x, door], [0, door], [b.x, door]], period: 0.5, phase: 0.23 },
    { path: [[1.1, 27], [1.1, -3.4]], doors: [[b.x, door], [c.x, door], [0, door]], period: 0.52, phase: 0.11 },
  ];
}
// Streets further off whose traffic leans on the fallen service, and some that do not.
export const BACK_ROUTES = [
  { path: [[-50, -15.4], [50, -15.4]], stop: 47, leans: true, period: 0.9 },
  { path: [[50, -25.8], [-50, -25.8]], stop: 44, leans: true, period: 0.8 },
  { path: [[-13, -100], [-13, -8]], stop: 74, leans: true, period: 0.75 },
  { path: [[13, -100], [13, -8]], stop: 70, leans: true, period: 0.85 },
  { path: [[-50, -46.6], [50, -46.6]], stop: 48, leans: true, period: 0.95 },
  { path: [[23.4, 14], [23.4, -100]], stop: 40, leans: false, period: 1.1 },
  { path: [[-23.4, -100], [-23.4, 14]], stop: 70, leans: false, period: 1.0 },
  { path: [[50, -67.4], [-50, -67.4]], stop: 50, leans: false, period: 1.2 },
];

const OLDEST = -46; // the first request drawn left before anyone was looking

// Every request visible at u seconds into the stage. land is when the healthy replica takes
// the packet (Infinity while nobody has answered). wait: 0 flowing … 1 stopped.
export function traffic(u, land, portrait) {
  const out = [];
  const push = (p, wait, scale, k) => { if (scale > 0.01) out.push({ x: p.x, z: p.z, dx: p.dx, dz: p.dz, wait, scale, kind: (((k * 7) % 11) + 11) % 11 % 4 }); };
  const ready = land + READY;
  routes(portrait).forEach((route, n) => {
    const L = length(route.path);
    let queued = 0;
    for (let k = Math.floor(OLDEST / route.period); ; k++) {
      const born = k * route.period + route.phase;
      if (born > u) break;
      const due = born + L / SPEED; // when it reaches the turn for its replica
      const door = route.doors[((k % 3) + 3) % 3];
      const blocked = due >= FAIL && due < ready;
      // those that find nobody wait in line, one behind another
      const place = blocked ? L - queued * GAP : L;
      if (blocked) queued++;
      const halt = born + place / SPEED;
      const release = blocked ? land + 0.15 + (queued - 1) * 0.05 : due;
      if (!blocked || u < release) {
        if (u >= due && !blocked) {
          // turning in
          const p = along(route.path, L);
          const q = along([[p.x, p.z], [door[0], p.z], door], (u - due) * SPEED);
          const total = length([[p.x, p.z], [door[0], p.z], door]);
          push(q, 0, clamp((total - (u - due) * SPEED) / 0.9), k);
        } else {
          const s = Math.min((u - born) * SPEED, place);
          const p = along(route.path, s);
          push(p, blocked ? smooth(Math.max(FAIL, halt - 0.5), halt + 0.05, u) : 0, smooth(0, 4, s), k);
        }
      } else {
        // let go: into a replica that answers
        const p = along(route.path, Math.min(place, (u - born) * SPEED));
        const to = door[0] === 0 ? route.doors.find((d) => d[0] !== 0) : door;
        const path = [[p.x, p.z], [p.x, -5], [to[0], -5], to];
        const run = (u - release) * SPEED * 2.2;
        push(along(path, run), Math.max(0, 1 - (u - release) * 4), clamp((length(path) - run) / 0.9), k);
      }
    }
  });
  BACK_ROUTES.forEach((route, n) => {
    const L = length(route.path);
    const here = along(route.path, route.stop);
    const dist = Math.abs(here.x) + Math.abs(here.z - TRIO_Z);
    const stall = route.leans ? ALERT + dist / ALARM_SPEED : Infinity;
    const go = land + dist / HEAL_SPEED;
    let queued = 0;
    for (let k = Math.floor(OLDEST / route.period); ; k++) {
      const born = k * route.period + n * 0.37;
      if (born > u) break;
      const due = born + route.stop / SPEED;
      const blocked = due >= stall && due < go && queued < 16;
      const place = blocked ? route.stop - queued * GAP * 1.15 : Infinity;
      if (blocked) queued++;
      let s = Math.min((u - born) * SPEED, place);
      let wait = 0;
      if (blocked) {
        const release = go + (queued - 1) * 0.08;
        if (u >= release) s = place + (u - release) * SPEED * 1.5;
        else wait = smooth(Math.max(stall, born + place / SPEED - 0.5), born + place / SPEED + 0.05, u);
      }
      if (s >= L) continue;
      push(along(route.path, s), wait, smooth(0, 4, s) * (1 - smooth(L - 4, L, s)), k + n);
    }
  });
  return out;
}

// ---------- the packet ----------
// beside the middle one, never in front of it: its fall has to be seen
export const WAIT = [3.6, -2.1, -4.6];
export const perch = (tower) => [tower.x, tower.top + 1.6, tower.z];
const inOut = (k) => k * k * (3 - 2 * k);
const arc = (a, b, k, high) => a.map((v, i) => lerp(v, b[i], inOut(k)) + (i === 1 ? Math.sin(Math.PI * k) * high : 0));

// Where the packet is, relative to the anchor; home is where the engine would put it.
export function cubeAt(u, s, home, portrait, calm = false) {
  const towers = trio(portrait);
  const goal = perch(towers[s.target - 1]);
  const ruin = [0, GROUND + STUMP + 1.25, TRIO_Z];
  const go = smooth(1.5, FAIL - 0.1, u);
  let p = home.map((v, i) => lerp(v, WAIT[i], go));
  // it stops short as the thing in front of it gives way
  const shove = (t) => (calm ? 0 : 1.8 * smooth(IMPACT, IMPACT + 0.2, t) * (1 - smooth(IMPACT + 0.6, IMPACT + 1.8, t)));
  p[2] += shove(u);
  // where it takes off from, if it leaves while still thrown back
  const from = [WAIT[0], WAIT[1], WAIT[2] + shove(s.at)];
  // leaning at the dead address each time it calls
  for (const at of [5.3, 6.3, 8.3]) {
    const q = clamp((u - at) / 0.5);
    if (u < s.jump && u < s.at) {
      const lean = Math.sin(Math.PI * q) * 0.6 * (calm ? 0.3 : 1);
      p[0] -= lean * 0.55;
      p[2] -= lean * 0.83;
    }
  }
  const high = calm ? 0.4 : 3.2;
  if (s.dead && u >= s.at) {
    p = arc(from, ruin, clamp((u - s.at) / DEAD_HOP), high * 0.4);
    if (u >= s.jump) p = arc(ruin, goal, clamp((u - s.jump) / DEAD_JUMP), high);
  } else if (u >= s.jump) p = arc(from, goal, clamp((u - s.jump) / JUMP), high);
  // and on with the journey as the city comes apart
  const leave = smooth(LEAVE, LEAVE + 2.6, u);
  if (leave > 0) p = p.map((v, i) => lerp(v, home[i], leave) + (i === 1 ? Math.sin(Math.PI * leave) * 1.5 : 0));
  return p;
}
// It is the protagonist: larger where the camera stands far off, never at the boundaries.
export const size = (u) => 1 + 0.5 * smooth(0.4, 1.8, u) * (1 - smooth(3.0, 4.4, u))
  + 0.5 * smooth(10.9, 12.4, u) * (1 - smooth(14.4, 16.0, u));

// When the city comes apart, what is well to either side of the way on (which bends from the
// replicas towards the next stage) stays standing while the rest leaves past it.
export const stays = (b) => b.kind < 0.5 && b.z < 6 && Math.abs(b.x - 13 * clamp((-b.z - 10) / 60)) > 11;

// Flattened by the landing, and back.
export function squash(u, land) {
  const q = u - land;
  if (q <= 0 || q > 0.8) return [1, 1];
  const k = 0.26 * Math.cos(q * 22) * Math.exp(-q * 7) * (1 - q / 0.8);
  return [1 + k, 1 - k * 0.85];
}
