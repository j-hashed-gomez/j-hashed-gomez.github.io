// Scene 2 as numbers: the batch queue, the translation of the request, how the reels move and
// where the machines stand. No THREE and no DOM here, so it can be tested on its own.
// Every function is a pure function of the seconds into the scene (u).
import { clamp, smooth, rng } from '../core/math.js';
import { REQUEST, ascii, ebcdic } from '../core/packet.js';

export const CHOICE_FROM = 5.2; // the console asks
export const AUTO = 7.4; // and answers itself
export const PRIORITIES = { 1: 12, 2: 7, 3: 2 }; // choice -> priority in the queue (higher goes first)
export const REMAINING = 0.4; // what the job already running still needs
export const TURN = 0.45; // what each job ahead of yours takes
export const OWN = 'JOSEGET';
// The night's batch schedule: each job waits for the one named in "after". Yours depends only on
// the job that is running, so its priority alone decides where it goes in.
export const RUNNING = { name: 'BKPNIGHT', prty: 9, after: null };
export const WAITING = [{ name: 'SORTWORK', prty: 10, after: 'BKPNIGHT' }, { name: 'RPTDAILY', prty: 8, after: 'SORTWORK' },
  { name: 'LOGMERGE', prty: 6, after: 'RPTDAILY' }, { name: 'ARCHIVE1', prty: 4, after: 'LOGMERGE' }];
export const AFTER = 'BKPNIGHT';
// the operator releases the held job a moment after giving it its priority
export const RELEASE = 0.35;
export const RATE = 400; // how much faster the operator's clock runs while you wait
export const DEADLINE = '06:00'; // the night's window closes (all of it is the scene's fiction)

// The initiator takes the highest priority first; yours waits for every job at or above it.
export const jobsAhead = (choice) => WAITING.filter((j) => j.prty >= PRIORITIES[choice]).length;
export const startOf = (choice, at) => Math.max(at, CHOICE_FROM) + REMAINING + jobsAhead(choice) * TURN;

// The order in which jobs run, with their times. Without a choice yours is held.
export function schedule(choice, at) {
  if (choice === null) return [{ ...RUNNING, from: -Infinity, to: Infinity }];
  const chosen = Math.max(at, CHOICE_FROM);
  const own = { name: OWN, prty: PRIORITIES[choice], after: AFTER };
  const ahead = WAITING.filter((j) => j.prty >= own.prty);
  const behind = WAITING.filter((j) => j.prty < own.prty);
  const runs = [{ ...RUNNING, from: -Infinity, to: chosen + REMAINING }];
  let t = chosen + REMAINING;
  for (const j of ahead) runs.push({ ...j, from: t, to: (t += TURN) });
  runs.push({ ...own, from: t, to: Infinity });
  for (const j of behind) runs.push({ ...j, from: Infinity, to: Infinity });
  return runs;
}

// The queue as the console shows it at u: what runs, then what waits, then what has ended.
export function queueAt(u, choice, at) {
  if (choice === null) {
    return [{ ...RUNNING, state: 'run' }, ...WAITING.map((j) => ({ ...j, state: 'wait' })), { name: OWN, prty: null, after: AFTER, state: 'held' }];
  }
  const runs = schedule(choice, at);
  const released = u >= Math.max(at, CHOICE_FROM) + RELEASE;
  return runs.map((j) => ({ name: j.name, prty: j.prty, after: j.after, state: u >= j.to ? 'end' : u >= j.from ? 'run' : j.name === OWN && !released ? 'held' : 'wait' }));
}

// The operator's clock. It races while you wait, the more the longer the wait.
export function clockAt(u, choice, at) {
  let seconds = 2 * 3600 + 47 * 60 + 10 + Math.max(0, u);
  if (choice !== null) {
    const chosen = Math.max(at, CHOICE_FROM);
    const waited = clamp(u - chosen, 0, startOf(choice, at) - chosen);
    seconds += waited * RATE;
  }
  const s = Math.floor(seconds);
  return [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

// When each job starts, by the operator's clock: estimated while yours is held (the queue
// without it), and as it really goes once you have given it its priority.
export function startsAt(choice, at) {
  const out = {};
  if (choice === null) {
    [RUNNING, ...WAITING].forEach((j, k) => { out[j.name] = k ? clockAt(CHOICE_FROM + REMAINING + (k - 1) * TURN, 3, CHOICE_FROM).slice(0, 5) : '02:00'; });
    return out;
  }
  const chosen = Math.max(at, CHOICE_FROM);
  for (const j of schedule(choice, at)) {
    out[j.name] = j.from === -Infinity ? '02:00' : j.from === Infinity
      ? clockAt(startOf(choice, at) + 0.7 + WAITING.findIndex((w) => w.name === j.name) * TURN, choice, chosen).slice(0, 5)
      : clockAt(j.from, choice, at).slice(0, 5);
  }
  return out;
}

// ---------- the translation ----------
export const ASCII = ascii(REQUEST);
export const EBCDIC = ebcdic(REQUEST);
export const FIRST_BYTE = 1.6;
// The request line by line, as the lamp wall at the end of the nave holds it: one column a byte.
export const LINES = REQUEST.match(/[^\n]*\n/g).map((l) => ebcdic(l));
// The head takes the first line a byte at a time (the bytes you can see in the cube), then the
// reel gathers speed: all of it is written before the console asks its question.
export const SLOW = 20;
export const BYTE_TIMES = (() => {
  const out = [];
  let t = FIRST_BYTE;
  for (let n = 0; n < ASCII.length; n++) {
    out.push(t);
    t += n < SLOW ? 0.2 * Math.pow(0.935, n) : 0.014;
  }
  return out;
})();
export const LAST_BYTE = BYTE_TIMES[BYTE_TIMES.length - 1];
// How many cells have gone past the head, continuous. Cell n is under the head when
// s = n + 0.5, which happens at BYTE_TIMES[n]: the capstan dwells, then steps a byte on.
export function tapeAt(u) {
  if (u < FIRST_BYTE - 0.3) return -5 * (1 - smooth(0.9, FIRST_BYTE - 0.3, u));
  let s = 0;
  for (let n = 0; n < BYTE_TIMES.length; n++) {
    const half = Math.min(0.13, (n + 1 < BYTE_TIMES.length ? BYTE_TIMES[n + 1] - BYTE_TIMES[n] : 0.05) * 0.4);
    if (u <= BYTE_TIMES[n] - half) break;
    s += smooth(BYTE_TIMES[n] - half, BYTE_TIMES[n] + half, u);
  }
  // once the last byte is written the reel runs on
  return s + Math.max(0, u - LAST_BYTE - 0.2) * 4;
}
export const translated = (u) => {
  let n = 0;
  while (n < BYTE_TIMES.length && u >= BYTE_TIMES[n]) n++;
  return n;
};
// Nine-track tape: the eight bits of the byte and one more that makes the ones odd.
export const parity = (byte) => {
  let ones = 0;
  for (let b = byte; b; b >>= 1) ones += b & 1;
  return ones % 2 ? 0 : 1;
};

// ---------- reels with inertia ----------
export const SPIN_TAU = 0.42; // how long the motor takes to bring a reel up
const run = (s) => (s > 0 ? s - SPIN_TAU * (1 - Math.exp(-s / SPIN_TAU)) : 0);
const up = (s) => (s > 0 ? 1 - Math.exp(-s / SPIN_TAU) : 0);
// windows: [from, to, speed in rad/s]. Returns the angle turned and the speed now.
export function spin(windows, u) {
  let angle = 0, speed = 0;
  for (const [from, to, w] of windows) {
    angle += w * (run(u - from) - (Number.isFinite(to) ? run(u - to) : 0));
    speed += w * (up(u - from) - (Number.isFinite(to) ? up(u - to) : 0));
  }
  return { angle, speed };
}
// The loop of tape hanging in a vacuum column overshoots when its reel starts or stops.
export function loopAt(windows, u, side) {
  let y = 0;
  for (const [from, to, w] of windows) {
    for (const [at, dir] of [[from, 1], [to, -1]]) {
      const s = u - at;
      if (!Number.isFinite(at) || s <= 0 || s > 3) continue;
      y += dir * Math.min(1, w / 6) * Math.exp(-s * 2.4) * Math.sin(s * 9.5 + side * 0.7) * (side ? -0.8 : 1);
    }
  }
  return clamp(y, -1, 1);
}

// ---------- the hall ----------
export const FLOOR = -3.5;
export const DRIVE = { w: 3.3, h: 8.2, d: 1.7 };
// Tape drives in two ranks, turned towards the aisle; the first one on the left is yours.
// Relative to where the packet rests; z runs away from the camera. The others are giants (s),
// so that they run out of the frame and dwarf the packet.
export const GIANT = 1.6;
export function drives(portrait) {
  const out = [];
  const add = (x, z, yaw, job = null, s = GIANT) => out.push({ x, z, yaw, job, s, n: out.length });
  // yours, at the operator's side
  if (portrait) add(-0.9, -4.4, 0.16, OWN, 1.15);
  else add(-5.0, -2.6, 0.42, OWN, 1.15);
  const wait = [RUNNING.name, ...WAITING.map((j) => j.name)];
  const side = portrait ? 6.0 : 9.6;
  // the ones the queue uses: down the right-hand rank, so that you see the turn travel
  // away from you, one machine at a time
  // (each a step nearer the middle than the one before, so none hides behind another)
  wait.forEach((job, k) => add(side + 0.4 - k * 0.7, -4.6 - k * 4.6, -0.55, job));
  for (let k = 0; k < 4; k++) add(-side - 2.8, -10.2 - k * 5.4, 0.55);
  // out of frame or nearly: they give the nave its near edge
  add(side + 3.4, 2.2, -0.8);
  add(-side - 3.6, 0.6, 0.8);
  return out;
}

// Behind them, banks twice as high: processors and control units.
export function banks(portrait) {
  const r = rng(2006);
  const side = portrait ? 12.5 : 17;
  const out = [];
  for (let k = 0; k < 8; k++) {
    for (const s of [-1, 1]) {
      out.push({ x: s * (side + r() * 1.6), z: -2 - k * 5.4 - r() * 1.5, yaw: -s * 0.75, w: 4.4 + r(), h: 17 + r() * 6, d: 2 });
    }
  }
  return out;
}

// When each drive turns: its job's turn, or the hall's own irregular traffic.
export function windowsOf(drive, choice, at) {
  if (drive.job) {
    return schedule(choice, at).filter((j) => j.name === drive.job && j.from !== Infinity)
      .map((j) => [j.from === -Infinity ? -30 : j.from, j.to, drive.job === OWN ? 8.5 : 6]);
  }
  const r = rng(100 + drive.n);
  const out = [];
  for (let t = -8 + r() * 3; t < 24;) {
    const len = 0.5 + r() * 1.8;
    out.push([t, t + len, (r() < 0.5 ? -1 : 1) * (2 + r() * 4)]);
    t += len + 0.8 + r() * 3;
  }
  return out;
}

// The order in which the machines are taken apart for the next world: the nearest first.
// It is the engine's own order for this boundary (core/matter.js, grammar 1).
export const unhinge = (z) => clamp((10 - z) / 44, 0, 1);

// ---------- the cartridge station beside your drive ----------
// A small DLT-style drive with a rack of cartridges: one of them goes in as your job starts.
export const STATION = { w: 1.9, h: 3.5, d: 1.5, slot: 3.05 };
export function station(drive, portrait) {
  const c = Math.cos(drive.yaw), s = Math.sin(drive.yaw);
  const across = (DRIVE.w * drive.s) / 2 + STATION.w / 2 + 0.15;
  return { x: drive.x + c * across + s * 0.9, z: drive.z - s * across + c * 0.9, yaw: drive.yaw - (portrait ? 0.1 : 0) };
}
// The cartridge's way, 0 in the operator's reach to 1 home in the slot: it comes in fast, is
// lined up, and is pushed in with a thud a little after your job starts.
export const THUD = 0.6; // seconds after the start
export const loading = (u, start) => (start === null ? 0 : smooth(start - 0.55, start + THUD, u));
