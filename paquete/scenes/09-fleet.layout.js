// Stage 9's numbers: where every destination and every copy of the packet is at any instant.
// Pure functions only, so that a frozen instant can be drawn again and the tests can run
// without a screen. Coordinates are relative to the stage's anchor; the camera looks to -z.
import { clamp, lerp, smooth, ease } from '../core/math.js';

// ---------- moments, in seconds into the stage ----------
export const SPLIT = 2.1; // the first rank of copies leaves the cube
export const RANK = 0.45; // one rank after another, on the beat
export const OPEN = 1.05; // how long a copy takes to reach its place
export const CUE_FROM = 4.1; // they can be shared out
export const AUTO = 7.5; // left alone they share themselves out
export const FLIGHT = 1.4; // from the formation to its socket
export const STUCK = 3.0; // how long a queue lasts before the load is shared again
export const AGAIN = 1.1; // the way from the queue to a free socket
export const PERIOD = 1.05; // the measure they all keep once served
export const DEPART = 12.0; // the copies come back into one
export const GONE = 13.7; // and the last of them has
export const HOLD = 0.3; // seated, the place holds its breath before the one hit
export const SECOND = 1.6; // after being served, the answers go up to the one who leads

export const FLOOR = -2.75;
export const EVEN = 6; // the choice that shares them out; 1..5 sends them all to one
export const COPIES = 15;
export const LANE = [-2.6, -1.35, 0, 1.35, 2.6]; // as in the world received (scenes/worlds.js)
export const laneX = (lane, z) => LANE[lane] * (1.3 + Math.max(0, -z) * 0.2);

// A wide screen sees them spread; a tall one brings the destinations nearer, closer
// together and taller, and stacks the depth. The cube that leads hangs over all of it.
export function plan(portrait) {
  const z = portrait ? -2.4 : -6;
  const side = portrait ? 1.1 : 1.2; // of a socket
  return {
    portrait,
    width: portrait ? 1.6 : 2.1,
    depth: 1.5,
    side,
    copy: side - 0.15,
    sockets: portrait ? [-1.4, 0.3, 2.0] : [-1.5, 0.0, 1.5], // heights of their centres
    clients: [0, 1, 2, 3, 4].map((i) => ({ x: portrait ? LANE[i] * 1.5 : laneX(i, z), z })),
    rows: portrait ? [0.4, 2.5, 4.6] : [-2.3, -0.75, 0.8], // of the formation, farthest first
    // stepped like a choir's risers, so that every rank shows its face
    risers: portrait ? [-0.3, -1.05, -1.82] : [-0.5, -1.15, -1.82],
    hero: portrait ? [0, 7.0, -1.0] : [0, 5.0, -2.6],
    heroSize: portrait ? 1.45 : 1.12,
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
  // hit: the one instant all five light. leave: when the copies go back into one.
  const hit = land + HOLD;
  return { value, at, poor, flooded, again, land, hit, leave: Math.max(DEPART, hit + 0.55), by: decision?.by ?? 'auto' };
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

// A place in the line at the door of the flooded destination: two abreast, climbing to the
// hollow, so that every one waiting can be counted and it is plain which door is jammed.
export function inLine(p, client, q) {
  const side = q % 2, row = Math.floor(q / 2);
  const x = p.clients[client].x + (side - 0.5) * (p.copy + 0.12);
  const z = p.clients[client].z + p.depth / 2 + 0.85 + row * (p.copy + 0.14);
  return [x, p.sockets[1] - 0.05 - row * 0.33, z];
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
  // each rank comes out as a row of five just under the cube: none over it, none on another
  const first = [p.hero[0] + (col - 2) * (p.portrait ? 1.2 : 1.75), p.hero[1] - (p.portrait ? 2.5 : 2.2), p.hero[2] + 0.6];
  if (u < born) return { p: first, size: 0, yaw: 0.42, seat: 0, own: 0 };
  const a = assign(s)[i];
  const grid = place(p, i);
  // out of the one cube and into its place in the formation
  const out = clamp((u - born) / OPEN);
  // a moment to be read where it appears, and then down to its place
  const e = ease(clamp((out - 0.12) / 0.88));
  let pos = mix3(first, grid, e);
  let size = lerp(0.35, 1.22, ease(clamp(out / 0.16))) - 0.22 * smooth(0.4, 0.95, out);
  let yaw = 0.42;
  let seat = 0;
  const own = smooth(0.0, 0.18, out);
  // while they wait for the word they breathe together, a wave running across the lanes
  const idle = smooth(born + OPEN, born + OPEN + 0.4, u) * (1 - smooth(s.at - 0.2, s.at, u));
  pos[1] += Math.sin(u * 2.2 - col * 0.7 - row * 0.35) * 0.035 * idle * (calm ? 0.3 : 1);

  const goal = socket(p, a.client, a.level);
  const lift = calm ? 0 : 0.7;
  if (u >= s.at) {
    if (!s.poor) {
      // front ranks have further to go and leave first: everyone arrives on the same beat
      const leave = s.at + col * 0.08 + row * -0.05 + 0.15;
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
      const k = ease(clamp((u - s.at - a.queue * 0.03) / 1.0));
      pos = mix3(grid, wait, k);
      if (!calm) pos[1] += Math.sin(Math.PI * k) * 0.5;
      yaw = lerp(0.42, 0.09 * (a.queue % 3 - 1), k);
      // pressed together: they shove at the door in surges that run back down the line
      const pressure = smooth(s.at + 1.0, s.at + 1.5, u) * (calm ? 0.15 : 1);
      const row = Math.floor(a.queue / 2);
      const shove = knock(s, u - row * 0.07);
      pos[2] -= pressure * shove * Math.max(0.08, 0.34 - row * 0.05);
      pos[0] += pressure * 0.055 * Math.sin(u * 13 + a.queue * 2.1) * (0.4 + shove);
      pos[1] += pressure * 0.04 * Math.sin(u * 11 + a.queue * 1.3);
      yaw += pressure * 0.12 * Math.sin(u * 7 + a.queue * 1.7);
      // and is shared out again, the tail of the line first
      const go = s.again + (11 - a.queue) * 0.012;
      if (u >= go) {
        const k2 = clamp((u - go) / (s.land - go));
        const from = pose(i, go - 1e-4, s, p, calm).p;
        pos = dock(from, goal, k2, calm ? 0.2 : 1.6);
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
    } else yaw = 0;
  }
  // and back into the one they came from
  const back = clamp((u - s.leave - (2 - row) * 0.12 - Math.abs(col - 2) * 0.04) / 1.45);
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
    filled[a.client][a.level] = smooth(early - 0.04, early + 0.06, u) * (1 - smooth(DEPART + 0.5, DEPART + 2.2, u));
  });
  const q = u - s.hit;
  const one = (x) => (x < 0 ? 0 : Math.exp(-x * 4.2) * smooth(0, 0.07, x));
  // the entry, and the second beat when the answers go up
  const beat = one(q) * (q < PERIOD ? 1 : 0) + 0.7 * one(q - SECOND - 0.55) * (secondBeat(s) ? 1 : 0);
  const out = 1 - smooth(DEPART + 0.5, DEPART + 2.4, u);
  return [0, 1, 2, 3, 4].map((c) => ({
    filled: filled[c],
    served: smooth(s.hit - 0.02, s.hit + 0.1, u) * out,
    beat: beat * out,
    strain: s.flooded === c ? smooth(s.at + 0.7, s.at + 1.5, u) * (1 - smooth(s.again, s.again + 0.9, u)) : 0,
    // left waiting with nothing to do while one is flooded
    idle: s.poor && s.flooded !== c ? smooth(s.at + 0.4, s.at + 1, u) * (1 - smooth(s.again + 0.4, s.land, u)) : 0,
    // they come up out of the floor, and sink back into it
    up: ease(clamp((u - 1.7 - Math.abs(c - 2) * 0.16) / 1.1)) * (1 - ease(clamp((u - DEPART - 0.45 - (2 - Math.abs(c - 2)) * 0.1) / 1.05))),
  }));
}

// Whether there is time left for the answers to go up before they all leave.
export const secondBeat = (s) => s.hit + SECOND + 0.7 < DEPART;

// The breath before the hit: 0..1, everything drawn down and then let go at once.
export const hush = (s, u) => smooth(s.hit - 0.42, s.hit - 0.12, u) * (1 - smooth(s.hit - 0.015, s.hit + 0.035, u));

// The surge of the queue against the jammed door: 0..1, three times while it is full.
export function knock(s, u) {
  if (!s.poor) return 0;
  let k = 0;
  for (const at of [1.35, 1.95, 2.55]) {
    const q = u - s.at - at;
    if (q > 0 && q < 0.4) k = Math.max(k, Math.sin((q / 0.4) * Math.PI));
  }
  return k;
}

// The cube the others come out of: where it is, relative to the anchor. home is where the
// engine would put it; it rises from there to lead from above and is back in it to go on.
export function heroAt(u, s, p, home, calm = false) {
  const go = ease(clamp((u - 1.35) / 0.8));
  const back = ease(clamp((u - DEPART - 0.5) / 2.4));
  const pos = home.map((v, i) => lerp(lerp(v, p.hero[i], go), v, back));
  if (!calm) {
    // the baton: up before each entry, down on it
    for (const at of [SPLIT, SPLIT + RANK, SPLIT + RANK * 2, s.at, s.again, s.hit, secondBeat(s) ? s.hit + SECOND + 0.55 : null]) {
      if (at === null) continue;
      const q = u - at;
      if (q > -0.28 && q < 0.4) pos[1] += q < 0 ? Math.sin(((q + 0.28) / 0.28) * Math.PI / 2) * 0.34 : 0.34 * Math.cos(clamp(q / 0.14) * Math.PI) * (1 - smooth(0.1, 0.4, q));
    }
  }
  return pos;
}
