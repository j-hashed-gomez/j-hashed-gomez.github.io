// Stage 1's clock and signal, with no drawing in it: the tape as cells of the tunnel, the
// volume control, and what the machine is doing at every instant. All pure, all testable.
import { packetAt, ascii, REQUEST, TAPE_WINDOW, tapeLoads } from '../core/packet.js';
import { clamp, smooth } from '../core/math.js';

// One cell of the tunnel lasts half a '0' pulse. Real pulses in Spectrum T-states:
// pilot 2168, sync 667 then 735, bit 0 two of 855, bit 1 two of 1710.
export const CELLS = { pilot: 5, sync: 2, zero: 2, one: 4 };
export const RED = 0, CYAN = 1, BLUE = 2, YELLOW = 3;

// Sync, then every bit of the block (flag, data, parity), most significant first.
export function tapeMap(bytes) {
  const cells = [];
  const run = (code, n) => { for (let i = 0; i < n; i++) cells.push(code); };
  run(RED, CELLS.sync);
  run(CYAN, CELLS.sync);
  const starts = [];
  for (const b of bytes) {
    starts.push(cells.length);
    for (let bit = 7; bit >= 0; bit--) {
      const n = (b >> bit) & 1 ? CELLS.one : CELLS.zero;
      run(YELLOW, n);
      run(BLUE, n);
    }
  }
  return { cells: Uint8Array.from(cells), starts };
}

export const BLOCK_BYTES = packetAt(0).bytes;
export const TEXT_BYTES = ascii(REQUEST);

export const HINT_FROM = 6.4; // the hint appears, and from then on an action counts
export const METER_FROM = 6.4; // the volume control appears and starts to move
export const AUTO = 9.6; // and is set by itself
export const AUTO_LEVEL = 60;
export const HOLD = 14.6; // the tape stops: a held breath before leaving

const LOW = 8, HIGH = 100, SPEED = 52; // per second
// The level while nobody has set it: a slow hand on the wheel, up and down.
export function sweep(u) {
  if (u < METER_FROM) return AUTO_LEVEL;
  const span = HIGH - LOW;
  const x = (AUTO_LEVEL - LOW + (u - METER_FROM) * SPEED) % (2 * span);
  return Math.round(LOW + (x <= span ? x : 2 * span - x));
}

export const WINDOW = TAPE_WINDOW;
// Seconds the reading head takes to run the length of the tube: unhurried, but home before leaving.
const reach = (from) => Math.min(1.7, 15.3 - from);

// The load as a function of the decision: when each thing happens, in seconds of the scene.
export function plan(at, level) {
  const ok = tapeLoads(level) === 1;
  const first = { sync: at + 0.3, data: at + 0.55, end: Math.min(at + 5.2, HOLD - 0.4) };
  if (ok) return { ok, at, level, first, fail: null, rewind: null, second: null };
  const fail = at + 1.9;
  const rewind = fail + 1.7;
  const data = rewind + 0.95;
  return { ok, at, level, first: { ...first, end: fail }, fail, rewind, second: { sync: data - 0.25, data, end: Math.max(data + 0.8, Math.min(data + 4, HOLD - 0.1)) } };
}

// Everything that changes on screen and in the loudspeaker at second u. `decided` is the
// engine's decision ({ value, at, by }) or null. Once the scene is over the tape has loaded.
export function stateAt(u, decided, dur = 19) {
  const chosen = decided
    ? { at: decided.at, level: decided.by === 'auto' ? AUTO_LEVEL : decided.value }
    : u >= dur ? { at: AUTO, level: AUTO_LEVEL } : null;
  const p = chosen && plan(chosen.at, chosen.level);
  const s = {
    plan: p, level: chosen ? chosen.level : sweep(u), locked: !!p,
    front: 0, bytes: 0, error: 0, rewinding: 0, loading: 0, done: false, phase: 'pilot', attempt: 0,
    drift: Math.min(u, HOLD),
  };
  if (!p) return s;
  const second = p.second && u >= p.rewind;
  const a = second ? p.second : p.first;
  s.attempt = second ? 1 : 0;
  s.front = smooth(a.data, a.data + reach(a.data), u);
  const full = TEXT_BYTES.length;
  const share = clamp((u - a.data - 0.25) / Math.max(0.1, a.end - a.data - 0.25));
  s.bytes = Math.floor(share * full);
  if (u >= a.sync) s.phase = u < a.data ? 'sync' : 'data';
  if (u >= a.data && u < a.end) s.loading = 1;
  if (!p.ok && !second) {
    // a tape that cannot be read gets a few bytes in and stops
    s.bytes = Math.floor(clamp((u - a.data - 0.25) / 1.1) * 7);
    if (u >= p.fail) {
      s.phase = 'error';
      s.loading = 0;
      s.error = smooth(p.fail, p.fail + 0.3, u);
    }
  }
  if (p.second && u >= p.rewind - 0.3 && u < p.second.sync) s.error = Math.min(s.error || (second ? 1 : 0), 1 - smooth(p.rewind - 0.3, p.rewind + 0.1, u));
  if (second && u < p.second.sync) {
    s.phase = 'rewind';
    s.rewinding = smooth(p.rewind, p.rewind + 0.95, u);
    s.front = smooth(p.first.data, p.first.data + reach(p.first.data), p.fail) * (1 - s.rewinding);
    s.bytes = Math.round(7 * (1 - s.rewinding));
  }
  if ((p.ok || second) && u >= a.end) {
    s.phase = 'done';
    s.done = true;
    s.bytes = full;
  }
  return s;
}
