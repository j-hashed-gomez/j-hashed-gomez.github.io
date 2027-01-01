// The image, as numbers: its five layers, the bytes that name them, where each one waits,
// how it travels and in what order they end up seated. Pure, so tests can read it.
import { clamp, lerp, smooth } from '../core/math.js';

// ---------- SHA-256 (synchronous: ?t= must draw the digests at once) ----------
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
export function sha256(bytes) {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const data = new Uint8Array(total);
  data.set(bytes);
  data[bytes.length] = 0x80;
  new DataView(data.buffer).setUint32(total - 4, bytes.length * 8);
  new DataView(data.buffer).setUint32(total - 8, Math.floor(bytes.length / 0x20000000));
  const view = new DataView(data.buffer);
  const w = new Uint32Array(64);
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, x] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (x + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      x = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = (h[i] + v) >>> 0; });
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('');
}

const utf8 = (s) => new TextEncoder().encode(s);

// ---------- the five layers, bottom first ----------
// bytes: what the layer is made of here, and what its digest is taken from.
// Shape, relative to where the packet rests: inner and outer half width, bottom and top.
// Each is narrower than the one below, so the order can be read from the shapes alone.
export const LAYERS = [
  { id: 1, key: 'base', name: { es: 'Sistema base', en: 'Base system' }, bytes: 'FROM ubi8/ubi-minimal\n',
    inner: 0, outer: 3.95, y0: -2.55, y1: -1.35 },
  { id: 2, key: 'runtime', name: { es: 'Runtime', en: 'Runtime' }, bytes: 'RUN microdnf install python38\n',
    inner: 1.55, outer: 3.45, y0: -1.35, y1: -0.52 },
  { id: 3, key: 'deps', name: { es: 'Dependencias', en: 'Dependencies' },
    bytes: 'COPY requirements.txt /app/\nRUN pip3 install -r /app/requirements.txt\n',
    inner: 1.55, outer: 3.0, y0: -0.52, y1: 0.28 },
  { id: 4, key: 'app', name: { es: 'Aplicación', en: 'Application' }, bytes: 'COPY server.py /app/\n',
    inner: 1.55, outer: 2.65, y0: 0.28, y1: 1.05 },
  { id: 5, key: 'config', name: { es: 'Configuración', en: 'Configuration' },
    bytes: 'COPY config.yaml /app/\nUSER 1001\nCMD ["python3", "/app/server.py"]\n', inner: 1.45, outer: 2.35, y0: 1.05, y1: 1.6 },
].map((l) => ({ ...l, digest: sha256(utf8(l.bytes)) }));

// The image is named, as a real one is, by the digest of a manifest listing its layers in order.
export function manifest(order = LAYERS.map((l) => l.id)) {
  return JSON.stringify({ schemaVersion: 2, layers: order.map((id) => ({ digest: `sha256:${LAYERS[id - 1].digest}`, size: utf8(LAYERS[id - 1].bytes).length })) });
}
export const IMAGE_DIGEST = sha256(utf8(manifest()));

// What really happens when a layer goes on before what it needs: the image is then the
// layers below it plus that one. RUN steps fail the build; copied files are only missed when
// a container is made from it. The application layer sets no command: over nothing there is
// none to run, and over the base image it is the base's shell that runs, and ends at once.
export function failure(picked, needed) {
  if (picked === 2 || picked === 3) {
    return { state: 'Build · Failed', text: needed === 1 ? 'error: /bin/sh: no such file or directory' : '/bin/sh: pip3: command not found (exit status 127)' };
  }
  if (picked === 4) {
    return needed === 1
      ? { state: 'CreateContainerError', text: 'Error: no command specified' }
      : { state: 'CrashLoopBackOff', text: 'Last State: Terminated · Reason: Completed · Exit Code: 0' };
  }
  // with no python3 the runtime cannot even create the container; with it, and no script,
  // the process starts, fails and is started again
  return needed <= 2
    ? { state: 'CreateContainerError', text: 'container create failed: exec: "python3": executable file not found in $PATH' }
    : { state: 'CrashLoopBackOff', text: "python3: can't open file '/app/server.py': [Errno 2] No such file or directory" };
}

// ---------- time (seconds into the stage) ----------
export const TAKE = -0.65; // ours take the places of stage 6's pieces, and close up solid
export const GATHER = [0.3, 1.85]; // they close into the five layers
export const SOLID = 1.9;
export const CUE_FROM = 2.4;
export const AUTO_FIRST = 4.3; // left alone, the first layer goes down here
export const AUTO_STEP = 1.05;
export const FLIGHT = 0.82; // one layer, from where it waits to its seat
export const EJECT = 2.15; // a wrong one: there, jammed, and back
export const LAST = 9.2; // no layer sets off later than this (a late jam's grace aside)
export const GRACE = 1.1; // after a wrong one is back, before the next leaves by itself
export const LEAVE = 12.5; // the finished image is cut into floor plates
export const SWAP = 17.6; // the next stage stands alone

// The visitor's picks from a decision: its value is the layers chosen, one digit each, and
// its times are those of each attempt (a single time plays the rest 1.5 s apart).
export function picksOf(decision) {
  if (!decision) return [];
  const digits = String(decision.value).split('').map(Number).filter((d) => d >= 1 && d <= 5);
  const times = decision.tries ?? [decision.at ?? CUE_FROM];
  const out = [];
  digits.forEach((id, k) => {
    // with fewer times than digits, the times belong to the first ones
    const at = k < times.length ? times[k] : decision.tries ? null : times[0] + k * 1.5;
    if (at !== null) out.push({ id, at });
  });
  return out;
}

// The digits still in force: after a rewind the engine drops the later times, and the layers
// picked at those times go with them.
export const held = (decision) => (decision ? String(decision.value).slice(0, decision.tries?.length) : '');

// The picks that were really tried, in order: what the record keeps.
export const accepted = (decision) => schedule(picksOf(decision)).filter((e) => e.by === 'visitor').map((e) => e.id);

const HURRY = 0.4; // the closest two layers ever follow one another
// one lands before the next sets off, unless time is short
const gap = (at, left) => (left ? Math.max(HURRY, Math.min(FLIGHT, (LAST - at) / left)) : FLIGHT);

// What happens: every attempt, by hand or by itself, in order. Always ends with the five
// seated, whatever was picked.
export function schedule(picks = []) {
  const events = [];
  let placed = 0;
  let busy = 0; // when the next may set off by itself
  let ready = 0; // and by hand: the visitor need not wait for one to land
  let auto = AUTO_FIRST;
  let grace = 0; // nothing leaves by itself before this
  let next = 0;
  while (placed < 5) {
    const need = placed + 1;
    const deadline = LAST - (4 - placed) * 0.85;
    const due = Math.max(grace, Math.min(auto, Math.max(deadline, busy)));
    const pick = picks[next];
    if (pick && pick.at < due && pick.at <= LAST) {
      next++;
      // too soon after the last one, while a wrong one is still out, or already seated: nothing
      if (pick.at < Math.max(ready, CUE_FROM) || pick.id < need) continue;
      const ok = pick.id === need;
      // nor is a wrong one tried when there is no longer time to see it through
      if (!ok && pick.at > LAST - (4 - placed) * HURRY - EJECT) continue;
      events.push({ id: pick.id, at: pick.at, ok, need, by: 'visitor' });
      if (ok) { placed++; busy = pick.at + gap(pick.at, 5 - placed); ready = pick.at + HURRY; auto = pick.at + FLIGHT + 1.7; }
      else { ready = busy = pick.at + EJECT; grace = auto = busy + GRACE; }
    } else {
      events.push({ id: need, at: due, ok: true, need, by: 'auto' });
      placed++;
      busy = due + gap(due, 5 - placed);
      ready = due + HURRY;
      auto = due + AUTO_STEP;
    }
  }
  return events;
}

export const landings = (events) => events.filter((e) => e.ok).map((e) => ({ id: e.id, at: e.at + FLIGHT }));
export const runsAt = (events) => landings(events)[4].at + 0.4;

// May the visitor try again at u?
export function free(events, u) {
  if (u < CUE_FROM || u > LAST) return false;
  if (events.some((e) => u >= e.at && u < e.at + (e.ok ? HURRY : EJECT))) return false;
  return landings(events).filter((l) => l.at <= u).length < 5;
}
export const needAt = (events, u) => Math.min(5, events.filter((e) => e.ok && e.at <= u).length + 1);
// Is there no longer time to see a wrong one through? schedule() does not try it then, so its
// button must not be offered.
export const tooLate = (events, u) => u > LAST - (5 - needAt(events, u)) * HURRY - EJECT;

// ---------- where they are ----------
// Where each one waits: never in the order they go in.
const ORDER_WIDE = [3, 4, 5, 1, 2];
const ORDER_TALL = [4, 1, 5, 2, 3];
const WIDE = [[-6.6, 3, -1], [-6.6, -1.5, 0.6], [6.4, 4.7, -2], [6.4, 2.1, -1], [6.2, -1.5, 0]];
const TALL = [[-2.25, 3.5, 0.4], [1.4, 5.1, -0.4], [-2.2, 6.9, -0.8], [1.7, 8.5, -1.4], [-0.4, 10.1, -2]];

export function station(id, tall) {
  const i = (tall ? ORDER_TALL : ORDER_WIDE).indexOf(id);
  const [x, y, z] = (tall ? TALL : WIDE)[i];
  return { x, y, z, scale: tall ? 0.7 : 0.94 };
}

const bez = (a, b, c, k) => lerp(lerp(a, b, k), lerp(b, c, k), k);

// Layer id at u: position of the middle of its underside, turn, tilt and size.
export function pose(id, u, events, tall, calm = false) {
  const layer = LAYERS[id - 1];
  const s = station(id, tall);
  const idle = calm ? 0 : 1;
  const home = { x: s.x, y: s.y + Math.sin(u * 1.1 + id * 1.7) * 0.1 * idle, z: s.z,
    yaw: Math.sin(u * 0.45 + id * 2.3) * 0.1 * idle + (s.x ? -Math.sign(s.x) * 0.16 : 0), tilt: 0, scale: s.scale, seated: false, jam: 0 };
  // the last attempt with this layer that has started
  let event = null;
  for (const e of events) if (e.id === id && e.at <= u) event = e;
  if (!event) return home;
  const t = u - event.at;
  if (!event.ok && t >= EJECT) return home;
  const seat = LAYERS[(event.ok ? id : event.need) - 1].y0;
  // above the shaft, then straight down
  // (no higher than it needs: close to the lens, its edges would sweep the whole frame)
  const over = { x: 0, y: seat + 2.1, z: 0 };
  const go = clamp(t / (FLIGHT * 0.72));
  const g = go * go * (3 - 2 * go);
  const drop = clamp((t - FLIGHT * 0.66) / (FLIGHT * 0.34));
  const d = drop * drop * drop;
  const p = {
    x: bez(home.x, home.x * 0.35, over.x, g),
    y: bez(home.y, Math.max(over.y, lerp(home.y, over.y, 0.5)) + (calm ? 0.2 : 0.9), over.y, g),
    z: bez(home.z, home.z + (tall ? 5 : 3.5), over.z, g),
    yaw: lerp(home.yaw, calm ? 0 : 0.22, g), tilt: 0, scale: lerp(home.scale, 1, g), seated: false, jam: 0,
  };
  p.y = lerp(p.y, seat, d);
  // it comes down turned and locks square in the last instant
  p.yaw *= 1 - smooth(0.82, 1, drop);
  if (event.ok) {
    if (t >= FLIGHT) return { x: 0, y: layer.y0, z: 0, yaw: 0, tilt: 0, scale: 1, seated: true, jam: 0 };
    return p;
  }
  // nothing under it: it cannot seat. It hangs crooked over the gap, then goes back.
  const jam = smooth(FLIGHT * 0.85, FLIGHT, t) * (1 - smooth(EJECT - 0.55, EJECT - 0.4, t));
  p.y = lerp(p.y, seat + 0.75, smooth(FLIGHT * 0.66, FLIGHT, t));
  // it hits the bars, bounces once and lies there, cocked
  const hit = clamp((t - FLIGHT) / 0.36);
  p.y += Math.sin(Math.PI * hit) * 0.3;
  p.yaw = lerp(p.yaw, 0.12, jam);
  p.tilt = jam * 0.13;
  p.jam = jam;
  const back = smooth(EJECT - 0.5, EJECT, t);
  if (back > 0) {
    p.x = bez(0, home.x * 0.5, home.x, back);
    p.y = bez(seat + 0.75, Math.max(home.y, 5), home.y, back);
    p.z = bez(0, tall ? 8 : 3, home.z, back);
    p.yaw = lerp(0.12, home.yaw, back);
    p.scale = lerp(1, home.scale, back);
    p.tilt *= 1 - back;
  }
  return p;
}
