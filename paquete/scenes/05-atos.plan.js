// Stage 5, the perimeter, as numbers: where the walls stand, when everything happens and
// what each choice does to the packet. Pure, so tests can read it.
import { packetAt, resetFor, sealed } from '../core/packet.js';
import { clamp, lerp, smooth } from '../core/math.js';

export const PORTS = [23, 443];

// Someone else's connection, not the visitor's: it reaches for port 23 while the gates ask,
// and is refused, so that even a visitor who does not act sees what 23 answers.
export const OTHER = { from: '198.51.100.77', hit: 9.5, run: 2.4 };

// Seconds into the stage.
export const IGNITE = 0.45; // the beams come on, as Ambar's wall gives way
export const OPEN = 2.3; // the cube's shell parts and the layers come out of it
export const READ_FROM = 3.2; // the light reads them, one at a time
export const LAYER_TIME = 1.125;
export const READ_TO = READ_FROM + 4 * LAYER_TIME;
export const FOLD = 7.8; // the layers go back in
export const CUE_FROM = 8.2; // the gates ask
export const AUTO = 12.3; // the packet takes 443 by itself
export const SOLIDIFY = 14.4; // the beams start to turn into stone (the boundary begins)
export const OVER = 16.0; // whatever was chosen, it has happened by now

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
// that it is over before the packet is let go.
export function timeline(port, at) {
  const refused = port === 23;
  const base = refused
    ? { fold: 0.15, go: 0.2, wall: 0.75, back: 1.1, resend: 2.5, go2: 2.8, cross: 3.5, clamp: 4.2, open: 4.6, clear: 5.2 }
    : { fold: 0.2, go: 0.3, cross: 1.1, clamp: 1.9, open: 2.3, clear: 2.9 };
  const k = clamp((OVER - at) / base.clear, 0.7, 1);
  return { ...Object.fromEntries(Object.entries(base).map(([n, v]) => [n, v * k])), k };
}

export function outcome(decision) {
  if (!decision) return null;
  const port = decision.value === 23 ? 23 : 443;
  // one fixed by the URL before the gates ask is played when they do
  const at = Math.max(decision.at, CUE_FROM);
  return { port, refused: port === 23, at, times: timeline(port, at) };
}

// The seal closes round the packet at the start of its way to 443, and is broken by the
// balancer. Seconds since the choice.
export const sealTimes = (plan) => {
  // sealed before it leaves: from the choice, or from the moment it is sent again
  const start = plan.refused ? plan.times.resend : 0;
  return { from: start, closed: start + 0.4 * plan.times.k, open: plan.times.open };
};

// The packet in hand at this instant: what the hex view and the cube show.
export function inHand(plan, tau, choices = {}) {
  const https = { ...choices, dport: 443, retried: !!plan?.refused };
  if (!plan) {
    // no port chosen yet: its two bytes, and the checksum that covers them, are open
    const p = packetAt(4, { ...choices, dport: 443 });
    const tcp = p.layers.find((l) => l.name === 'TCP').start;
    return { ...p, unknown: [2, 3, 16, 17].map((i) => tcp + i), note: { es: p.note.es.replace('443', '¿?'), en: p.note.en.replace('443', '?') } };
  }
  if (plan.refused) {
    const sent = packetAt(4, { ...choices, dport: 23 });
    if (tau < plan.times.back) return sent;
    // the answer is held in the hand while it is read, then the request goes again
    if (tau < plan.times.resend) return resetFor(sent);
  }
  const seal = sealTimes(plan);
  const clear = packetAt(4, https);
  return tau >= seal.from && tau < seal.open ? sealed(clear) : clear;
}

const ramp = (a, b, x) => smooth(a, b, x);
const mix3 = (a, b, k) => a.map((v, n) => lerp(v, b[n], k));

// Where the cube is, relative to the stage, and how big it looks. home is where the
// engine would have it.
export function cubePose(u, plan, tall, calm, home) {
  const G = gateX(tall);
  const rest = [0, tall ? -0.2 : -0.35, 0.6];
  // while it is read it stands clear of its layers: to the left, or above them
  const reading = tall ? [0, 3.9, 0] : [-5.35, -0.1, 0];
  const read = ramp(OPEN + 0.55, OPEN + 1.3, u) * (1 - ramp(FOLD, FOLD + 0.6, u));
  let p = mix3(rest, reading, read);
  let scale = lerp(1, tall ? 0.72 : 0.9, read);
  p = mix3(home, p, ramp(0.4, 1.8, u));
  let squash = [1, 1];
  if (plan) {
    const T = plan.times, tau = u - plan.at;
    const mouth = [G, -1.2, BALANCER_Z + 1.3];
    // (it rises as it leaves, off the balancer's name)
    const out = [G, -0.4, -9.4];
    const travel = (from, t0, t1) => {
      const k = ramp(t0, t1, tau);
      const q = mix3(from, mouth, k);
      // it lines up with the gate before it goes through
      q[0] = lerp(from[0], G, ramp(t0, lerp(t0, t1, 0.4), tau));
      q[1] = lerp(from[1], mouth[1], ramp(t0, lerp(t0, t1, 0.4), tau));
      return q;
    };
    if (plan.refused) {
      const face = [-G, -0.75, WALL_Z + 1.15];
      // it gathers speed all the way into the closed gate
      const run = clamp((tau - T.go) / (T.wall - T.go));
      const hit = Math.pow(run, 2.8);
      const line = ramp(T.go, lerp(T.go, T.wall, 0.6), tau);
      let q = [lerp(p[0], face[0], line), lerp(p[1], face[1], line), lerp(p[2], face[2], hit)];
      // and is thrown back, hard and far towards the viewer, slowing as it comes
      const thrown = clamp((tau - T.wall - 0.08) / 0.85);
      const fly = 1 - Math.pow(1 - thrown, 4);
      const landing = [tall ? -0.4 : -3.1, -0.8, tall ? 1.8 : 2.0];
      if (thrown > 0) {
        q = mix3(face, landing, fly);
        if (!calm) q[1] += Math.sin(thrown * Math.PI) * 0.8;
      }
      const s = tau - T.wall;
      if (!calm && s > 0 && s < 0.7) {
        const k = 0.5 * Math.cos(s * 17) * Math.exp(-s * 6) * (1 - s / 0.7);
        squash = [1 + k, 1 - k * 0.85];
      }
      p = q;
      if (tau > T.go2) p = travel(landing, T.go2, T.clamp);
    } else if (tau > T.go) {
      p = travel(p, T.go, T.clamp);
    }
    if (tau > T.open) p = mix3(mouth, out, ramp(T.open + 0.3, T.clear + 0.9, tau));
    scale = lerp(scale, 0.82, ramp(0, 0.5, tau));
    // smaller in the jaws, so that the machine that holds it can be seen
    scale = lerp(scale, tall ? 0.48 : 0.62, ramp(T.cross, T.clamp, tau));
  }
  // and it lets go of the packet as the path sets off again
  const free = 1 - ramp(OVER + 0.2, OVER + 1.8, u);
  return { p: mix3(home, p, free), scale: lerp(1, scale, free), squash };
}

// When the balancer and its servers go down through the floor, out of the way of the stones:
// once it has broken the seal.
export const sinkFrom = (plan) => Math.max(SOLIDIFY + 0.6, plan ? plan.at + plan.times.open + 0.1 : 0);

// On a tall screen the stage 6 camera comes in with the packet's place near its right edge:
// how far, in world units along the camera's right, to draw it back in. camera is up to date.
export function keepIn(at, camera, scratch) {
  if (camera.aspect >= 1) return null;
  scratch.set(...at).applyMatrix4(camera.matrixWorldInverse);
  const half = -scratch.z * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  const over = scratch.x - half * 0.6;
  if (over <= 0) return null;
  scratch.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(-over);
  return [scratch.x, scratch.y, scratch.z];
}

// The shell of the cube, 0 whole to 1 parted: open while the layers are out of it.
export const splitAt = (u) => ramp(OPEN, OPEN + 0.5, u) * (1 - ramp(FOLD + 0.25, FOLD + 0.7, u));
