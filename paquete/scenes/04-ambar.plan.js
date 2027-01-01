// Stage 4 as numbers: the aisle, the switch, the traffic on the fibre and the timing of
// the one choice. Pure and seeded, so tests can read it. Positions are relative to where
// the packet rests; the camera looks towards -z.
import { rng, clamp, lerp, smooth } from '../core/math.js';
import { TRUNK_VLANS } from '../core/packet.js';

export { TRUNK_VLANS };
export const VLANS = [10, 20, 30]; // one access port block for each
export const VLAN_HEX = { 10: '29c7ff', 20: '30ff80', 30: 'ffc930' };

// Seconds into the stage.
export const CUE_FROM = 4.4; // the ports ask
export const AUTO = 7.6; // VLAN 20 is chosen by itself

// Seconds after the choice.
export const ENTER = 0.45; // the frame is inside the switch
export const CLAMP = 1.2; // the four bytes of the tag are in
export const TIMES = {
  right: { wave: 2.4, exit: 2.4, rest: 5.4 },
  // wrong: offered to the trunk, not carried, silence, the timer runs out, sent again
  wrong: { offer: 1.3, drop: 1.65, resend: 2.85, clamp: 3.7, wave: 4.5, exit: 4.5, rest: 6.05 },
};
export const WAVE_SPEED = 18; // metres a second, the front of the change running down the aisle
export const RIDE = 1.5; // seconds the packet rides its lit fibre down the aisle

export const FLOOR = -3.81;
export const RACKS = { count: 16, z0: 9, pitch: 2.9, face: 4.3, depth: 2.3, units: 26, unit: 0.27, low: -3.7 };
export const rackZ = (k) => RACKS.z0 - k * RACKS.pitch;
export const unitY = (u) => RACKS.low + u * RACKS.unit;

// The switch: four units of the fifth rack on the right. s runs along its face (screen
// right, towards the near end of the aisle), v is up, w comes out into the aisle.
export const SWITCH = { rack: 4, side: 1, unit: 11, units: 4 };
SWITCH.centre = [RACKS.face, unitY(SWITCH.unit) + (RACKS.unit * (SWITCH.units - 1)) / 2, rackZ(SWITCH.rack)];
export const onSwitch = (s, v, w = 0) => [SWITCH.centre[0] - w, SWITCH.centre[1] + v, SWITCH.centre[2] + s];
export const BLOCKS = { 10: -0.74, 20: -0.15, 30: 0.44 }; // where each VLAN's ports are, along s
export const TRUNK_S = 0.93;
export const PORT_V = -0.1;

// What one decision (or none) leads to. Returns null until there is one.
export function outcome(decision) {
  if (!decision) return null;
  const chosen = VLANS.includes(decision.value) ? decision.value : 20;
  const dropped = !TRUNK_VLANS.includes(chosen);
  const times = dropped ? TIMES.wrong : TIMES.right;
  return { at: decision.at, chosen, dropped, times, carried: dropped ? 20 : chosen };
}

// The frame in hand tau seconds after the choice, as arguments for the packet model.
export function inHand(plan, tau) {
  if (!plan) return { vlan: null };
  if (plan.dropped && tau >= plan.times.resend) return tau >= plan.times.clamp ? { vlan: 20, resent: true } : { vlan: null, resent: true };
  return { vlan: tau >= CLAMP ? plan.chosen : null };
}

// ---------- the racks ----------
export const DEVICES = { srv1: 1, srv2: 2, switch: 1, patch: 1, blank: 1, store: 3 };
const MIX = ['srv1', 'srv1', 'srv1', 'srv2', 'srv2', 'srv2', 'store', 'patch', 'switch', 'blank'];

export function devices() {
  const r = rng(4011);
  const out = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < RACKS.count; k++) {
      const own = side === SWITCH.side && k === SWITCH.rack;
      let u = 0;
      while (u < RACKS.units) {
        if (own && u === SWITCH.unit) { u += SWITCH.units; continue; }
        const top = own && u < SWITCH.unit ? SWITCH.unit : RACKS.units;
        let type = MIX[Math.floor(r() * MIX.length)];
        if (DEVICES[type] > top - u) type = r() < 0.5 ? 'blank' : 'srv1';
        out.push({ side, k, u, type, units: DEVICES[type], shade: 0.75 + r() * 0.5, seed: r() });
        u += DEVICES[type];
      }
    }
  }
  return out;
}

// ---------- the traffic ----------
// A flow is a train of frames from one port to another: it leaves a light on the face of
// one server, climbs to the tray, runs along it and comes down to another. Every blink of
// an activity light is one of these leaving or arriving.
export const FLOW_SPEED = 16; // metres a second
export const TRAY = { x: 2.75, y: 4.05 };
export function flows(count = 110) {
  const r = rng(4022);
  const out = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const end = () => {
      let k = Math.floor(r() * RACKS.count);
      // keep the switch's own face clear
      if (side === SWITCH.side && k === SWITCH.rack) k += 1;
      const u = 1 + Math.floor(r() * (RACKS.units - 2));
      return { k, u, p: [side * (RACKS.face - 0.02), unitY(u), rackZ(k) + (r() - 0.5) * 1.8] };
    };
    const a = end();
    let b = end();
    if (b.k === a.k) b = { ...b, k: (b.k + 5) % RACKS.count, p: [b.p[0], b.p[1], rackZ((b.k + 5) % RACKS.count) + 0.4] };
    const lane = (r() - 0.5) * 0.55;
    const high = TRAY.y + r() * 0.12;
    const out1 = side * (RACKS.face - 0.18 - r() * 0.12);
    const way = [a.p, [out1, a.p[1] + 0.02, a.p[2]], [out1, 3.35, a.p[2]], [side * (TRAY.x + lane), high, a.p[2] - Math.sign(a.p[2] - b.p[2]) * 0.5],
      [side * (TRAY.x + lane), high, b.p[2] + Math.sign(a.p[2] - b.p[2]) * 0.5], [out1, 3.35, b.p[2]], [out1, b.p[1] + 0.02, b.p[2]], b.p];
    let length = 0;
    for (let j = 1; j < way.length; j++) length += Math.hypot(way[j][0] - way[j - 1][0], way[j][1] - way[j - 1][1], way[j][2] - way[j - 1][2]);
    out.push({ way, length, a: a.p, b: b.p, vlan: VLANS[i % 3], period: 1.7 + r() * 3.4, phase: r() * 8, burst: 0.25 + r() * 0.55 });
  }
  return out;
}

// Whether the port at the start (delay 0) or the end (delay length/speed) is busy at t.
export const busy = (flow, t, delay = 0) => (((t - flow.phase - delay) % flow.period) + flow.period) % flow.period < flow.burst;

// ---------- the choreography ----------
const span = (x, a, b) => clamp((x - a) / (b - a));
const io = (k) => k * k * (3 - 2 * k);
const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// Where the packet waits at the switch, and at what size.
export const waiting = (tall) => (tall ? onSwitch(0, 2.3, 0.5) : onSwitch(-1.5, 0.42, 0.75));
export const SMALL = 0.3;
const FAR = [1.2, 1.1, -8]; // down the aisle, where reduced motion keeps it while the camera comes in
export const TRUNK_SIZE = 0.11;
const RIDING = 0.75;

// Where the packet is (relative to the stage, or null to leave it on the fixed path) and how big.
export function packetPose(u, plan, home, tall, calm = false, seen = null) {
  const pose = staged(u, plan, home, tall, calm, seen);
  if (!plan || !calm || !seen) return pose;
  // upright and calm, it also stays in sight while the camera turns back to the aisle
  const tau = u - plan.at, T = plan.times;
  const q = io(span(tau, T.wave - 1.0, T.wave)) * (1 - io(span(tau, T.rest - 0.9, T.rest)));
  return { p: mix3(pose.p, seen, q), scale: lerp(pose.scale, SMALL, q) };
}

function staged(u, plan, home, tall, calm, seen) {
  // upright and calm it waits where the lens sees it, and does not cross the screen
  const near = (calm && seen) || waiting(tall);
  // reduced motion: it is out of the way before the camera comes in, and never near the lens
  const go = calm ? io(span(u, 3.0, 5.6)) : io(span(u, 3.0, 4.9));
  const from = calm ? mix3(home, seen ?? FAR, io(seen ? span(u, 0.05, 0.9) : span(u, 0.3, 1.9))) : home;
  let p = mix3(from, near, go);
  // it draws in first and travels small: its bright faces do not sweep across the frame
  let scale = lerp(1, SMALL, io(calm ? span(u, 0.3, 1.5) : span(u, 2.2, 3.5)));
  if (!plan) return { p, scale };
  const tau = u - plan.at;
  if (tau <= 0) return { p, scale };
  const T = plan.times;
  const access = (v) => onSwitch(BLOCKS[v], PORT_V, 0.02);
  const front = (v) => onSwitch(BLOCKS[v], PORT_V + 0.05, 0.55);
  const trunk = onSwitch(TRUNK_S, PORT_V, 0.1);
  const trunkOut = onSwitch(TRUNK_S + (tall ? -0.04 : 0.22), PORT_V + 0.44, 0.34); // above it, clear of the labels
  // into the chosen port
  const into = (from, v, k) => ({
    p: k < 0.55 ? mix3(from, front(v), io(k / 0.55)) : mix3(front(v), access(v), io((k - 0.55) / 0.45)),
    scale: k < 0.55 ? lerp(SMALL, 0.17, io(k / 0.55)) : lerp(0.17, 0, io((k - 0.55) / 0.45)),
  });
  // inside the switch it shows at the trunk, where it waits to cross
  const held = (since) => {
    const k = io(span(since, ENTER, ENTER + 0.35));
    return { p: mix3(trunk, trunkOut, k), scale: TRUNK_SIZE * k };
  };
  // out on its fibre, ahead of the change it makes, and back to its place on the path
  const leave = () => {
    if (calm) {
      const k = io(span(tau, T.exit, T.rest));
      return { p: mix3(trunkOut, home, k), scale: lerp(TRUNK_SIZE, 1, k) };
    }
    // the way back is never hurried: a late choice rides for less
    const turn = Math.min(T.exit + RIDE, T.rest - 1.15);
    const ride = span(tau, T.exit, turn);
    const back = io(span(tau, turn, T.rest));
    const on = along(ride * ride * (3 - 2 * ride) * ((turn - T.exit) / RIDE), trunkOut); // a short ride goes less far
    return { p: mix3(on, home, back), scale: lerp(lerp(TRUNK_SIZE, RIDING, io(span(ride, 0, 0.6))), 1, back) };
  };
  if (!plan.dropped) return tau >= T.exit ? leave() : tau < ENTER ? into(near, plan.chosen, span(tau, 0, ENTER)) : held(tau);
  if (tau < ENTER) return into(near, plan.chosen, span(tau, 0, ENTER));
  if (tau < T.resend) {
    // refused: it goes out where it stands
    const h = held(tau);
    return { p: h.p, scale: h.scale * (1 - smooth(T.drop - 0.1, T.drop + 0.25, tau)) };
  }
  if (tau < T.exit) {
    // the same request again, from where it was sent, by the port of VLAN 20
    const since = tau - T.resend;
    if (since < 0.3) return { p: calm ? near : mix3(tall ? onSwitch(-0.9, 2.9, 0.5) : onSwitch(-1.3, 0.1, 0.5), near, io(span(since, 0, 0.3))), scale: SMALL * 0.6 * smooth(0, 0.18, since) };
    if (since < 0.75) {
      const k = into(near, 20, span(since, 0.3, 0.75));
      return { p: k.p, scale: k.scale * lerp(0.6, 1, span(since, 0.3, 0.5)) };
    }
    return held(since - 0.75 + ENTER * 0.5);
  }
  return leave();
}

// The ride: from the trunk port along the first stretch of PATH (declared below), by length.
const along = (k, from) => {
  const way = PATH.slice(0, 7);
  way[0] = from;
  const lengths = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1], p[2] - way[i][2]));
  let left = clamp(k) * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  return mix3(way[i], way[i + 1], clamp(left / lengths[i]));
};

// How far the change of link lights has run (metres from the switch), or -1.
export function waveRadius(u, plan) {
  if (!plan) return -1;
  const since = u - plan.at - plan.times.wave;
  return since < 0 ? -1 : since * WAVE_SPEED;
}

// The path the frame takes once through: trunk port, up the rack, into the tray, away.
export const PATH = [
  onSwitch(TRUNK_S, PORT_V, 0.04), onSwitch(TRUNK_S + 0.12, PORT_V - 0.02, 0.26), onSwitch(TRUNK_S + 0.42, PORT_V + 0.2, 0.2), onSwitch(TRUNK_S + 0.46, PORT_V + 1.3, 0.16),
  [RACKS.face - 0.4, 3.3, SWITCH.centre[2] + 1.5], [TRAY.x, TRAY.y - 0.06, SWITCH.centre[2]], [TRAY.x - 0.2, TRAY.y - 0.06, -9],
  [1.2, TRAY.y - 0.2, -20], [0.2, 2.4, -34], [0, 0.4, -37.6],
];
