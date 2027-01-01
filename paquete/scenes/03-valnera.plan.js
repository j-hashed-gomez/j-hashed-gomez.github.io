// The timing and choreography of stage 3, as pure functions of the seconds into the scene
// and of the one decision. Positions are relative to where the packet rests.
import { clamp, lerp, smooth } from '../core/math.js';

export const T451 = 5.6; // the first attempt is turned away
export const ACT_FROM = 6.0; // the refusal has been seen: from here a press is an attempt
export const WINDOW = 7.2; // from here a retry is late enough to be accepted
export const AUTO = 10.4; // the queue retries by itself
export const CARD = AUTO + 1.0;
export const LEAVES = 13.2; // the river starts to file away
export const GATE_Z = -7; // the bridge that is the mail server
export const SHUTTER_Z = -6.2;
export const WATER = -2.75;
const RIDE = -1.45; // how low the packet sits while the river carries it
const AT_GATE = -4.7;

// What the visitor's attempts (or none) lead to. One that comes too soon is turned away
// again and may be repeated; if none comes late enough, the queue does what a real mail
// server does: it waits and comes back.
export function outcome(decision) {
  const tries = decision?.by === 'visitor' ? (decision.tries ?? [decision.at]).filter((u) => u >= ACT_FROM - 1e-6) : [];
  const inTime = tries.find((u) => u >= WINDOW - 1e-6);
  // the instants at which the early ones are refused
  const early = tries.filter((u) => u < WINDOW - 1e-6).map((u) => u + 0.6);
  return { early, retry: inTime ?? AUTO };
}

// May the visitor try again at second u?
// A refusal needs a moment to be answered; once the clock is full, nothing makes a press wait.
export const again = (decision, u) => decision.by === 'visitor' && u < AUTO && (u >= WINDOW ? u > decision.at : u >= decision.at + 0.9)
  && outcome(decision).retry === AUTO;

// When the job card is up: it follows the acceptance.
export const cardAt = (plan) => [plan.retry + 1.0, 16.8];

// How warm the evening turns once the letter is taken in.
export const warmth = (u, plan) => smooth(plan.retry + 0.3, plan.retry + 2.0, u) * (1 - smooth(12.2, 13.8, u));

const io = (k) => k * k * (3 - 2 * k);
const out = (k) => 1 - Math.pow(1 - k, 3);
const span = (u, a, b) => clamp((u - a) / (b - a));

// Where the packet is, as an offset from the fixed path.
export function ride(u, plan, calm = false) {
  let x = 0, y = RIDE * smooth(0.2, 2.2, u), z;
  const { retry, early } = plan;
  if (u < 1.6) z = 8.5 * smooth(0, 1.6, u);
  else if (u < T451) z = lerp(8.5, AT_GATE, io(span(u, 1.6, 5.3)));
  else if (u < retry) {
    // thrown back, then circling in the eddy while it waits its turn
    const back = out(span(u, T451, T451 + 0.7));
    z = lerp(AT_GATE, -2.4, back);
    x = 2.3 * smooth(T451, T451 + 1.1, u) * (1 - smooth(retry - 0.8, retry, u));
    y += Math.sin(span(u, T451, T451 + 0.7) * Math.PI) * (calm ? 0.25 : 0.9);
    for (const refused of early) {
      const k = span(u, refused - 0.6, refused + 0.55);
      // half way to the shutter and back
      z = lerp(z, AT_GATE, 0.55 * Math.sin(k * Math.PI));
      x *= 1 - 0.55 * Math.sin(k * Math.PI);
    }
  } else {
    z = lerp(-2.4, AT_GATE, io(span(u, retry, retry + 0.9)));
    // and it goes in slowly: this is the moment it was waiting for
    z = lerp(z, -12, io(span(u, retry + 1.0, retry + 2.8)));
  }
  // gives the offset back as the path itself sets off for the next world
  const home = 1 - smooth(13.4, 15.6, u);
  y += 0.1 * Math.sin(u * 2.3) * smooth(1, 2, u);
  return [x * home, y * home, z * home];
}

// The shutter of your arch: 0 open .. 1 down, with a little bounce as it lands.
export function shutter(u, plan, calm = false) {
  const drop = span(u, T451 - 0.1, T451 + 0.16);
  const rise = smooth(plan.retry + 0.4, plan.retry + 1.7, u);
  const since = u - (T451 + 0.16);
  const bounce = !calm && since > 0 && since < 0.5 ? Math.abs(Math.sin(since * 19)) * 0.055 * (1 - since * 2) : 0;
  return clamp(drop * drop - bounce - rise);
}

// How much of the traffic of your arch has moved over to its neighbours.
export const diverted = (u, plan) => smooth(T451 - 0.2, T451 + 1.3, u) * (1 - smooth(plan.retry + 0.6, plan.retry + 1.8, u));

// The greylisting delay, drawn as a clock that runs once from the first refusal.
export const delay = (u) => (u < T451 ? 0 : span(u, T451 + 0.1, WINDOW));

export const departure = (u) => clamp((u - LEAVES) / 5.1);

// Junk does not wait: one after another tries the shutter while it is down, and sinks.
export const JUNK_EVERY = 0.72;
export function junkHits(plan) {
  const hits = [];
  for (let at = T451 + 0.45; at < plan.retry - 0.2; at += JUNK_EVERY) hits.push(at);
  return hits;
}
export const SPLASH = 1.1; // from the shutter to the water

// The camera of this scene: [time, eye, aim, fov].
export const SHOTS = {
  wide: [
    [1.6, [20, 11, 45], [-2, 0.3, -8], 40],
    [3.3, [16, 7.5, 34], [-2, -1.6, -7], 40],
    [5.4, [7.6, 1.6, 9.4], [-1.6, -0.05, -5.6], 40],
    [10.0, [8.3, 2.1, 10.4], [-1.6, -0.1, -5.6], 40],
    [12.3, [2.6, 0.9, 6.4], [-0.9, -0.9, -8], 42],
    [14.3, [0.3, 0.5, -2.2], [2.6, -1.0, -30], 46],
    [17.0, [4, 1, -36], [11, -1, -76], 46],
  ],
  tall: [
    [1.6, [9, 19, 58], [0, -3.5, -8], 52],
    [3.3, [6.5, 12.5, 40], [0, -1.8, -7], 52],
    [5.4, [3.6, 3.4, 15.5], [-0.15, 0.5, -5.8], 54],
    [10.0, [4.0, 3.8, 16.5], [-0.15, 0.4, -5.8], 54],
    [12.3, [1.5, 1.4, 10], [-0.1, -0.4, -8], 54],
    [14.3, [0.2, 0.6, -1.4], [2.4, -0.8, -30], 54],
    [17.0, [4, 1.2, -34], [11.5, -1, -76], 52],
  ],
};
