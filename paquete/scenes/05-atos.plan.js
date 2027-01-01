// Stage 5, the perimeter, as numbers: where the walls stand, when everything happens and
// what each choice does to the packet. Pure, so tests can read it.
import { packetAt, resetFor } from '../core/packet.js';
import { clamp, lerp, smooth } from '../core/math.js';

export const PORTS = [23, 443];

// Seconds into the stage.
export const IGNITE = 1.3; // the beams come on
export const OPEN = 2.3; // the cube opens into its layers
export const READ_FROM = 3.0; // the scan starts at the top layer
export const READ_TO = 6.2; // and leaves the bottom one
export const FOLD = 6.5; // the layers go back in
export const CUE_FROM = 6.9; // the gates ask
export const AUTO = 9.4; // the packet takes 443 by itself
export const SOLIDIFY = 14.4; // the beams start to turn into stone (the boundary begins)

// The set, relative to where the packet rests. The camera looks towards -z.
export const FLOOR = -4.6;
export const WALL_Z = -5.5;
export const BALANCER_Z = -12;
export const INNER_Z = -24;
export const gateX = (tall) => (tall ? 1.85 : 4.1);
export const gateHalf = (tall) => (tall ? 1.12 : 1.6);
export const LINTEL = 1.75;

// The beams of the outer wall, with the two gates left open in it.
export function outerBeams(tall) {
  const G = gateX(tall), half = gateHalf(tall);
  const out = [];
  const step = 1.2;
  for (let i = -15; i <= 15; i++) {
    const x = i * step;
    if (Math.abs(Math.abs(x) - G) < half + 0.35) continue;
    out.push(x);
  }
  return out;
}

// The inner wall: ten columns, four ranks. These are the rods that become the stone of the
// next stage (06-monolith.art.js starts its pieces from the same places).
export const INNER = { cols: 10, ranks: 4, pitch: 2.3, rankPitch: 1.4, height: 28 };
export const innerRod = (col, rank) => [(col - (INNER.cols - 1) / 2) * INNER.pitch, INNER_Z - rank * INNER.rankPitch];

// The times of one choice, in seconds since it was made. A late one is played faster, so
// that it is over before the walls turn to stone.
export function timeline(port, at) {
  const refused = port === 23;
  const base = refused
    ? { fold: 0.25, go: 0.45, wall: 1.45, back: 1.9, resend: 3.1, go2: 3.5, cross: 4.3, clamp: 5.0, open: 5.45, clear: 6.0 }
    : { fold: 0.25, go: 0.55, cross: 1.55, clamp: 2.45, open: 2.95, clear: 3.55 };
  const k = clamp((SOLIDIFY - 0.2 - at) / base.clear, 0.6, 1);
  return { ...Object.fromEntries(Object.entries(base).map(([n, v]) => [n, v * k])), k };
}

export function outcome(decision) {
  if (!decision) return null;
  const port = decision.value === 23 ? 23 : 443;
  return { port, refused: port === 23, at: decision.at, times: timeline(port, decision.at) };
}

// The packet in hand at this instant: what the hex view and the cube show.
export function inHand(plan, tau, choices = {}) {
  if (!plan) return packetAt(4, { ...choices, dport: 443 });
  if (!plan.refused) return packetAt(4, { ...choices, dport: 443 });
  const sent = packetAt(4, { ...choices, dport: 23 });
  if (tau < plan.times.back) return sent;
  // the answer is held in the hand while it is read, then the request goes again
  if (tau < plan.times.resend) return resetFor(sent);
  return packetAt(4, { ...choices, dport: 443, resent: true });
}

const ramp = (a, b, x) => smooth(a, b, x);
const mix3 = (a, b, k) => a.map((v, n) => lerp(v, b[n], k));

// Where the cube is, relative to the stage, and how big it looks. home is where the
// engine would have it.
export function cubePose(u, plan, tall, calm, home) {
  const G = gateX(tall);
  const rest = [0, tall ? -0.2 : -0.35, 0.6];
  // while it is read it stands clear of its layers: to the left, or above them
  const reading = tall ? [0, 4.55, 0] : [-4.65, -0.1, 0];
  const read = ramp(OPEN - 0.4, OPEN + 0.5, u) * (1 - ramp(FOLD - 0.1, FOLD + 0.6, u));
  let p = mix3(rest, reading, read);
  let scale = lerp(1, tall ? 0.72 : 0.9, read);
  p = mix3(home, p, ramp(0.4, 2.0, u));
  let squash = [1, 1];
  if (plan) {
    const T = plan.times, tau = u - plan.at;
    const mouth = [G, -0.75, BALANCER_Z + 1.3];
    const gate = [G, -0.75, WALL_Z];
    const out = [G, -0.75, -9.4];
    const travel = (from, t0, t1) => {
      const k = ramp(t0, t1, tau);
      const q = mix3(from, mouth, k);
      // it lines up with the gate before it goes through
      q[0] = lerp(from[0], G, ramp(t0, lerp(t0, t1, 0.45), tau));
      q[1] = lerp(from[1], mouth[1], ramp(t0, lerp(t0, t1, 0.45), tau));
      return q;
    };
    let start = T.go;
    let from = p;
    if (plan.refused) {
      const face = [-G, -0.75, WALL_Z + 1.15];
      // it gathers speed all the way into the closed gate
      const run = clamp((tau - T.go) / (T.wall - T.go));
      const hit = Math.pow(run, 2.4);
      const line = ramp(T.go, lerp(T.go, T.wall, 0.5), tau);
      let q = [lerp(p[0], face[0], line), lerp(p[1], face[1], line), lerp(p[2], face[2], hit)];
      // and is thrown back, hard, slowing as it comes
      const thrown = clamp((tau - T.back) / 0.8);
      const fly = 1 - Math.pow(1 - thrown, 3);
      const landing = [tall ? -0.3 : -1.6, -0.9, 1.6];
      if (tau > T.back) {
        q = mix3(face, landing, fly);
        if (!calm) q[1] += Math.sin(thrown * Math.PI) * 0.7;
      }
      const s = tau - T.wall;
      if (!calm && s > 0 && s < 0.7) {
        const k = 0.3 * Math.cos(s * 22) * Math.exp(-s * 7) * (1 - s / 0.7);
        squash = [1 + k, 1 - k * 0.85];
      }
      p = q;
      from = landing;
      start = T.go2;
      if (tau > start) p = travel(from, start, T.cross + (T.cross - start) * 0.35);
      if (tau > T.cross) p = travel(from, start, T.clamp);
    } else if (tau > T.go) {
      p = travel(from, start, T.clamp);
    }
    if (tau > T.open) p = mix3(mouth, out, ramp(T.open, T.clear + 0.5, tau));
    scale = lerp(scale, 0.82, ramp(0, 0.5, tau));
  }
  // and it lets go of the packet as the path sets off again
  const free = 1 - ramp(SOLIDIFY + 0.3, SOLIDIFY + 2.2, u);
  return { p: mix3(home, p, free), scale: lerp(1, scale, free), squash };
}
