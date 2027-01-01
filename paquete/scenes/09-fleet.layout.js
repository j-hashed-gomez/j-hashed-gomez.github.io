// Stage 9's numbers: where every destination and every copy of the packet is at any instant.
// Pure functions only, so that a frozen instant can be drawn again and the tests can run
// without a screen. Coordinates are relative to the stage's anchor; the camera looks to -z.
import { clamp, lerp, smooth, ease } from '../core/math.js';

// ---------- moments, in seconds into the stage ----------
export const SPLIT = 2.25; // the first rank of copies leaves the cube
export const RANK = 0.44; // one rank after another, on the beat
export const OPEN = 1.15; // how long a copy takes to reach its place
export const CUE_FROM = 4.6; // they can be shared out
export const AUTO = 7.0; // left alone they share themselves out
export const FLIGHT = 1.5; // from the formation to its socket
export const STUCK = 2.1; // how long a queue lasts before the load is shared again
export const AGAIN = 1.5; // the way from the queue to a free socket
export const PERIOD = 1.05; // the measure they all keep once served
export const DEPART = 11.25; // the copies come back into one
export const GONE = 13.0; // and the last of them has

export const FLOOR = -2.75;
export const EVEN = 6; // the choice that shares them out; 1..5 sends them all to one
export const COPIES = 15;
export const LANE = [-2.6, -1.35, 0, 1.35, 2.6]; // as in the world received (scenes/worlds.js)
export const laneX = (lane, z) => LANE[lane] * (1.3 + Math.max(0, -z) * 0.2);

// A wide screen sees them spread; a tall one brings the destinations nearer and stacks the depth.
export function plan(portrait) {
  const z = portrait ? -2.4 : -6;
  const side = portrait ? 1.02 : 1.2; // of a socket
  return {
    portrait,
    width: portrait ? 1.6 : 2.1,
    depth: 0.82,
    side,
    copy: side - 0.17,
    sockets: portrait ? [-1.55, -0.23, 1.09] : [-1.5, 0.0, 1.5], // heights of their centres
    clients: [0, 1, 2, 3, 4].map((i) => ({ x: laneX(i, z), z })),
    rows: portrait ? [0.3, 1.75, 3.2] : [-2.3, -0.75, 0.8], // of the formation, farthest first
    // stepped like a choir's risers, so that every rank shows its face
    risers: [-0.5, -1.15, -1.82],
    hover: -1.95,
    hero: portrait ? [0, -1.5, 6.8] : [0, -1.72, 4.1],
    heroSize: portrait ? 0.74 : 0.62,
  };
}

export const socket = (p, client, level) => [p.clients[client].x, p.sockets[level], p.clients[client].z + 0.04];
export const place = (p, i) => {
  const z = p.rows[Math.floor(i / 5)];
  return [laneX(i % 5, z), p.risers[Math.floor(i / 5)], z];
};

// The decision, turned into what happens and when.
export function story(decision) {
  const value = decision && [1, 2, 3, 4, 5, 6].includes(decision.value) ? decision.value : EVEN;
  const at = decision ? Math.max(decision.at, CUE_FROM) : AUTO;
  const poor = value !== EVEN;
  const flooded = poor ? value - 1 : null;
  const again = poor ? at + STUCK : null; // when the load is shared again
  const land = poor ? again + AGAIN : at + FLIGHT; // all of them served
  return { value, at, poor, flooded, again, land, by: decision?.by ?? 'auto' };
}

// Where each copy ends: client and level of its socket, and, if it had to wait, its place
// in the line. Shared evenly, each lane goes to its own destination.
export function assign(s) {
  const list = Array.from({ length: COPIES }, (_, i) => ({ client: i % 5, level: 2 - Math.floor(i / 5), queue: null }));
  if (!s.poor) return list;
  const k = s.flooded;
  // the flooded one takes its own lane's three; the rest line up, the nearest lanes first
  const waiting = [];
  for (let i = 0; i < COPIES; i++) if (i % 5 !== k) waiting.push(i);
  waiting.sort((a, b) => Math.abs((a % 5) - k) - Math.abs((b % 5) - k) || a - b);
  waiting.forEach((i, q) => { list[i].queue = q; });
  return list;
}

// A place in the line before the flooded destination. It starts at its door and folds back on
// itself across the floor, as a queue does, so that every one waiting can be counted.
export function inLine(p, client, q) {
  const step = p.copy + (p.portrait ? 0.14 : 0.3);
  const row = Math.floor(q / 6);
  const way = client > 2 ? -1 : 1; // towards the middle
  const head = Math.max(-step * 2.5, Math.min(step * 2.5, p.clients[client].x));
  const from = client === 2 ? -step * 2.5 : head;
  const n = row ? 5 - (q % 6) : q % 6;
  const x = way > 0 ? Math.min(from, step * 2.5 - step * 5) + n * step : Math.max(from, step * 5 - step * 2.5) - n * step;
  return [x, p.hover + row * 0.02, p.clients[client].z + (p.portrait ? 1.5 : 2.2) + row * (p.portrait ? 1.6 : 2.1)];
}

const mix3 = (a, b, k) => a.map((v, n) => lerp(v, b[n], k));

// Into a socket: across and up first, then straight in, so that none cuts through a wall.
function dock(from, to, k, lift) {
  const front = [to[0], to[1], to[2] + 1.7];
  const a = ease(clamp(k / 0.72));
  const b = ease(clamp((k - 0.62) / 0.38));
  const p = mix3(mix3(from, front, a), to, b);
  p[1] += Math.sin(Math.PI * clamp(k / 0.72)) * lift;
  return p;
}

// The pose of copy i at u: position, size (0 = not there), yaw, how seated it is (0..1),
// and how far it has become a packet of its own (0 = still the original).
export function pose(i, u, s, p, calm = false) {
  const row = Math.floor(i / 5);
  const col = i % 5;
  const born = SPLIT + row * RANK + Math.abs(col - 2) * 0.045;
  if (u < born) return { p: p.hero.slice(), size: 0, yaw: 0.5, seat: 0, own: 0 };
  const a = assign(s)[i];
  const grid = place(p, i);
  // out of the one cube and into its place in the formation
  const out = clamp((u - born) / OPEN);
  const e = ease(out); // slow to part from the cube, so that it is seen to come out of it
  let pos = mix3(p.hero, grid, e);
  if (!calm) pos[1] += Math.sin(Math.PI * e) * (1.5 - row * 0.25);
  // peeled off the cube at very nearly its own size, and settling to theirs
  let size = lerp(p.heroSize * 2 / p.copy, 1, smooth(0.05, 0.75, out));
  let yaw = lerp(0.5 + Math.PI / 2, 0.42, ease(out));
  let seat = 0;
  const own = smooth(0.35, 0.85, out);
  // while they wait for the word they breathe together, a wave running across the lanes
  const idle = smooth(born + OPEN, born + OPEN + 0.4, u) * (1 - smooth(s.at - 0.2, s.at, u));
  pos[1] += Math.sin(u * 3.4 - col * 0.7 - row * 0.35) * 0.1 * idle * (calm ? 0.3 : 1);

  const goal = socket(p, a.client, a.level);
  const lift = calm ? 0 : 0.7;
  if (u >= s.at) {
    if (!s.poor) {
      // front ranks have further to go and leave first: everyone arrives on the same beat
      const leave = s.at + row * -0.09 + 0.18;
      const k = clamp((u - leave) / (s.land - leave));
      pos = dock(grid, goal, k, lift);
      yaw = lerp(0.42, 0, smooth(0, 0.7, k));
      seat = k >= 1 ? 1 : 0;
    } else if (a.queue === null) {
      const k = clamp((u - s.at - 0.08 * (2 - a.level)) / 1.1);
      pos = dock(grid, goal, k, lift);
      yaw = lerp(0.42, 0, smooth(0, 0.7, k));
      seat = k >= 1 ? 1 : 0;
    } else {
      const wait = inLine(p, s.flooded, a.queue);
      const k = ease(clamp((u - s.at - a.queue * 0.045) / 0.85));
      pos = mix3(grid, wait, k);
      if (!calm) pos[1] += Math.sin(Math.PI * k) * 0.5;
      yaw = lerp(0.42, 0.06 * (a.queue % 3 - 1), k);
      // each one runs into the one ahead and is held there
      const hit = u - s.at - a.queue * 0.045 - 0.85;
      if (!calm && hit > 0 && hit < 0.5) pos[2] += 0.16 * Math.sin(hit * 18) * Math.exp(-hit * 8);
      // and is shared out again, the tail of the line first
      const go = s.again + (11 - a.queue) * 0.028;
      if (u >= go) {
        const k2 = clamp((u - go) / (s.land - go));
        pos = dock(wait, goal, k2, calm ? 0.2 : 1.9);
        yaw = lerp(yaw, 0, smooth(0, 0.7, k2));
        seat = k2 >= 1 ? 1 : 0;
      }
    }
  }
  if (u >= s.land) {
    seat = 1;
    pos = goal.slice();
    // driven home together, and then keeping one measure
    const q = u - s.land;
    if (!calm) {
      if (q < 0.45) pos[2] -= 0.22 * Math.sin((q / 0.45) * Math.PI) * (1 - q / 0.45);
      const n = Math.floor(q / PERIOD), f = q / PERIOD - n;
      // a quarter turn each measure, one destination after another: a hand passing over them
      const turn = ease(clamp((f * PERIOD - a.client * 0.07) / 0.5));
      yaw = (n + (n >= 1 ? turn : 0) - (n >= 1 ? 1 : 0)) * (Math.PI / 2);
      if (n >= 1) pos[2] += Math.sin(Math.PI * turn) * 0.3;
    } else yaw = 0;
  }
  // and back into the one they came from
  const back = clamp((u - DEPART - (2 - row) * 0.12 - Math.abs(col - 2) * 0.04) / 1.45);
  if (back > 0) {
    const k = ease(back);
    const from = socket(p, a.client, a.level);
    const front = [from[0], from[1], from[2] + 1.6];
    pos = mix3(mix3(from, front, ease(clamp(back / 0.35))), p.hero, ease(clamp((back - 0.2) / 0.8)));
    if (!calm) pos[1] += Math.sin(Math.PI * k) * 1.1;
    size = lerp(1, 0.4, smooth(0.6, 1, back));
    if (back >= 1) size = 0;
    yaw = lerp(0, 0.5, k);
    seat = 1 - smooth(0, 0.2, back);
  }
  return { p: pos, size, yaw, seat, own };
}

// How each destination stands: sockets filled (0..1 each), flooded strain, and the light of
// having been served, which every one of them gets on the same instant.
export function clients(u, s, p) {
  const who = assign(s);
  const filled = Array.from({ length: 5 }, () => [0, 0, 0]);
  who.forEach((a, i) => {
    const early = s.poor && a.queue === null ? s.at + 1.1 + 0.08 * (2 - a.level) : s.land;
    filled[a.client][a.level] = smooth(early - 0.04, early + 0.06, u) * (1 - smooth(DEPART + 0.2, DEPART + 1.5, u));
  });
  const q = u - s.land;
  const beat = q < 0 ? 0 : Math.exp(-(q % PERIOD) * 4.2) * smooth(0, 0.07, q % PERIOD) * (q < PERIOD ? 1 : 0.22);
  const out = 1 - smooth(DEPART + 0.2, DEPART + 1.8, u);
  return [0, 1, 2, 3, 4].map((c) => ({
    filled: filled[c],
    served: smooth(s.land - 0.02, s.land + 0.22, u) * out,
    beat: beat * out,
    strain: s.flooded === c ? smooth(s.at + 0.7, s.at + 1.5, u) * (1 - smooth(s.again, s.again + 0.9, u)) : 0,
    // left waiting with nothing to do while one is flooded
    idle: s.poor && s.flooded !== c ? smooth(s.at + 0.4, s.at + 1, u) * (1 - smooth(s.again + 0.4, s.land, u)) : 0,
    // they come up out of the floor, and sink back into it
    up: ease(clamp((u - 1.7 - Math.abs(c - 2) * 0.16) / 1.1)) * (1 - ease(clamp((u - DEPART - 0.9 - (2 - Math.abs(c - 2)) * 0.12) / 1.3))),
  }));
}

// The cube the others come out of: where it is, relative to the anchor. home is where the
// engine would put it; it leaves that place to conduct and is back in it to go on.
export function heroAt(u, s, p, home, calm = false) {
  const go = ease(clamp((u - 1.35) / 0.9));
  const back = ease(clamp((u - DEPART - 0.6) / 2.2));
  const pos = home.map((v, i) => lerp(lerp(v, p.hero[i], go), v, back));
  if (!calm) {
    pos[1] += Math.sin(Math.PI * go) * 0.6;
    // the baton: up before each entry, down on it
    for (const at of [SPLIT, SPLIT + RANK, SPLIT + RANK * 2, s.at, s.again, s.land]) {
      if (at === null) continue;
      const q = u - at;
      if (q > -0.28 && q < 0.4) pos[1] += q < 0 ? Math.sin(((q + 0.28) / 0.28) * Math.PI / 2) * 0.28 : 0.28 * Math.cos(clamp(q / 0.14) * Math.PI) * (1 - smooth(0.1, 0.4, q));
    }
  }
  return pos;
}
