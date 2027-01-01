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

export const TYPE_FROM = 4.4; // the command is typed, key by key
export const KEY = 0.13; // seconds a key
export const COMMAND = 'LOAD ""CODE';
export const METER_FROM = 5.4; // the volume control appears and starts to move
export const HINT_FROM = METER_FROM; // the hint appears, and from then on an action counts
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

// The first byte of each line of the request.
export const LINE_STARTS = TEXT_BYTES.reduce((a, b, i) => (b === 10 && i + 1 < TEXT_BYTES.length ? [...a, i + 1] : a), [0]).slice(0, 4);

// What the walls carry: the pilot tone (-1) or the tape from some byte on. Each change comes
// out of the screen as a wave: one when the load starts, one for each new line of the request,
// and one that takes it all back when the tape is rewound.
export function waveAt(u, p) {
  const waves = [];
  const load = (a, lines) => LINE_STARTS.slice(0, lines).forEach((byte, k) => {
    waves.push({ at: k ? a.data + 0.25 + (byte / TEXT_BYTES.length) * (a.end - a.data - 0.25) : a.data, byte, hit: k === 0 });
  });
  if (p) {
    load(p.first, p.ok ? 4 : 1);
    if (!p.ok) { waves.push({ at: p.rewind, byte: -1, hit: false }); load(p.second, 4); }
  }
  let from = -1, to = -1, at = 0, hit = false;
  for (const w of waves) if (u >= w.at) { from = to; to = w.byte; at = w.at; hit = w.hit; }
  return { from, to, since: u - at, hit };
}

// The load as a function of the decision: when each thing happens, in seconds of the scene.
export function plan(at, level) {
  const ok = tapeLoads(level) === 1;
  const first = { sync: at + 0.3, data: at + 0.55, end: Math.min(at + 3.5, HOLD - 0.4) };
  if (ok) return { ok, at, level, first, fail: null, rewind: null, second: null };
  const fail = at + 1.9;
  const rewind = fail + 1.7;
  const data = rewind + 0.95;
  return { ok, at, level, first: { ...first, end: fail }, fail, rewind, second: { sync: data - 0.25, data, end: Math.max(data + 0.8, Math.min(data + 2.6, HOLD - 0.1)) } };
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
    keys: Math.round(clamp((u - TYPE_FROM) / (KEY * COMMAND.length)) * COMMAND.length), bytes: 0, error: 0, rewinding: 0, loading: 0, done: false, phase: 'pilot', attempt: 0,
    drift: Math.min(u, HOLD),
  };
  if (!p) return s;
  const second = p.second && u >= p.rewind;
  const a = second ? p.second : p.first;
  s.attempt = second ? 1 : 0;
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
    s.bytes = Math.round(7 * (1 - s.rewinding));
  }
  if ((p.ok || second) && u >= a.end) {
    s.phase = 'done';
    s.done = true;
    s.bytes = full;
  }
  return s;
}
