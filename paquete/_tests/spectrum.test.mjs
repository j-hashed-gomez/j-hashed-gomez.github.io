// Stage 1. Run from the repository root:  node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { packetAt, ascii, REQUEST, TAPE_WINDOW, tapeLoads } from '../core/packet.js';
import { STAGES, OUT } from '../core/timeline.js';
import {
  CELLS, RED, CYAN, BLUE, YELLOW, AUTO, AUTO_LEVEL, LINE_STARTS, COMMAND, waveAt, HINT_FROM, METER_FROM, TEXT_BYTES, tapeMap, sweep, plan, stateAt,
} from '../scenes/01-spectrum.tape.js';
import { pieces, REEL_KIND } from '../scenes/01-spectrum.cabinets.js';
import { landscape, SCREEN_RATIO, METER_RATIO } from '../scenes/01-spectrum.layout.js';
import { tube, onTube, warp, loadedCode, emit, typed, drawMeter, INK, pixelAt, FLYING, charAt, homewards } from '../scenes/01-spectrum.art.js';
import createScene, { composition, widen, SHOTS } from '../scenes/01-spectrum.js';
import { pixels, hasGlyph } from '../scenes/01-spectrum.font.js';
import { mixAt } from '../scenes/01-spectrum.sound.js';

const block = packetAt(0).bytes;

// Reads the tape back the way the machine does: by the length of each pulse.
function decode({ cells }) {
  const runs = [];
  for (const c of cells) {
    if (runs.length && runs[runs.length - 1].code === c) runs[runs.length - 1].n++;
    else runs.push({ code: c, n: 1 });
  }
  assert.deepEqual(runs.slice(0, 2), [{ code: RED, n: CELLS.sync }, { code: CYAN, n: CELLS.sync }]);
  const bits = [];
  for (let i = 2; i < runs.length; i += 2) {
    assert.equal(runs[i].code, YELLOW);
    assert.equal(runs[i + 1].code, BLUE);
    assert.equal(runs[i].n, runs[i + 1].n, 'the two pulses of a bit are equal');
    bits.push(runs[i].n === CELLS.one ? 1 : 0);
  }
  return Array.from({ length: bits.length / 8 }, (_, k) => bits.slice(k * 8, k * 8 + 8).reduce((a, b) => (a << 1) | b, 0));
}

test('the stripes are the real block: flag, request and checksum, one pulse length per bit', () => {
  const read = decode(tapeMap(block));
  assert.deepEqual(read, block);
  assert.equal(read[0], 0xff);
  assert.deepEqual(read.slice(1, -1), ascii(REQUEST));
  assert.equal(read.reduce((a, b) => a ^ b, 0), 0, 'parity closes the block');
  assert.equal(tapeMap(block).starts.length, block.length);
});

test('the volume window decides whether the tape loads, and the packet records it', () => {
  assert.equal(tapeLoads(AUTO_LEVEL), 1);
  assert.equal(tapeLoads(TAPE_WINDOW[0] - 1), 2);
  assert.equal(tapeLoads(TAPE_WINDOW[1] + 1), 2);
  assert.deepEqual(packetAt(0).record, { volume: null, loads: 1 });
  assert.deepEqual(packetAt(0, { volume: 15 }).record, { volume: 15, loads: 2 });
  assert.match(packetAt(0, { volume: 90 }).note.es, /volumen 90 % · cargado a la segunda/);
  assert.match(packetAt(0, { volume: 60 }).note.en, /volume 60%$/);
  assert.deepEqual(packetAt(0, { volume: 15 }).bytes, block, 'the decision changes no byte of the block');
});

test('the wheel sweeps through both sides of the window, the same way every time', () => {
  const seen = [];
  for (let u = METER_FROM; u < AUTO; u += 0.05) seen.push(sweep(u));
  assert.ok(Math.min(...seen) < TAPE_WINDOW[0] - 20 && Math.max(...seen) > TAPE_WINDOW[1] + 15);
  const good = seen.filter((v) => tapeLoads(v) === 1).length / seen.length;
  assert.ok(good > 0.3 && good < 0.55, `a good moment is ${Math.round(good * 100)}% of the time`);
  assert.equal(sweep(0), AUTO_LEVEL);
  assert.equal(sweep(8.2), sweep(8.2));
});

test('nobody can lose: every moment and level ends loaded before the scene leaves', () => {
  const leave = STAGES[0].dur - OUT;
  assert.ok(HINT_FROM < AUTO && AUTO < leave - 4);
  for (let at = 0; at <= AUTO; at += 0.2) {
    for (const level of [1, 30, 42, 60, 78, 90, 100]) {
      const p = plan(at, level);
      const end = (p.second ?? p.first).end;
      assert.ok(end <= leave + 0.1, `loaded at ${end.toFixed(2)} (at ${at}, level ${level})`);
      const s = stateAt(leave + 0.2, { at, value: level, by: 'visitor' });
      assert.deepEqual([s.phase, s.bytes, s.error], ['done', TEXT_BYTES.length, 0]);
      assert.equal(s.keys, 11);
    }
  }
});

test('a wrong volume shows the report, rewinds and loads again', () => {
  const d = { at: 7, value: 15, by: 'visitor' };
  const p = plan(7, 15);
  const phases = [];
  for (let u = 7; u < 16; u += 0.05) {
    const s = stateAt(u, d);
    if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
    assert.ok(s.error >= 0 && s.error <= 1);
  }
  assert.deepEqual(phases, ['pilot', 'sync', 'data', 'error', 'rewind', 'sync', 'data', 'done']);
  assert.equal(stateAt(p.fail + 0.8, d).error, 1);
  assert.ok(stateAt(p.fail + 0.8, d).bytes < 8, 'only a few bytes got in');
  const good = { at: 7, value: 60, by: 'visitor' };
  for (let u = 7; u < 16; u += 0.1) assert.equal(stateAt(u, good).error, 0);
});

test('left alone it sets itself and loads; before that nothing has started', () => {
  assert.deepEqual([stateAt(3, null).phase, stateAt(3, null).bytes, stateAt(3, null).keys], ['pilot', 0, 0]);
  assert.equal(stateAt(AUTO + 3, { at: AUTO, value: 1, by: 'auto' }).level, AUTO_LEVEL);
  // once the next stage is on screen the engine gives no decision
  assert.equal(stateAt(19.5, null, 19).phase, 'done');
});

test('the tube closes on itself and its walls face inwards', () => {
  for (const portrait of [false, true]) {
    const t = tube(portrait);
    const start = onTube(t, 0), end = onTube(t, t.length - 1e-6);
    assert.ok(Math.hypot(start[0] - end[0], start[1] - end[1]) < 1e-3);
    let before = start;
    for (let s = 0.1; s < t.length; s += 0.1) {
      const p = onTube(t, s);
      assert.ok(Math.hypot(p[0] - before[0], p[1] - before[1]) < 0.11, 'no gaps');
      assert.ok(p[0] * p[2] + p[1] * p[3] < 0, 'the normal points to the axis');
      before = p;
    }
  }
  const straight = warp(3, 2, 8);
  assert.deepEqual(straight.map((v) => Math.round(v * 1000) / 1000), [3, 2, 0]);
  const map = tapeMap(block);
  for (let r = 0; r < 140; r++) assert.ok([RED, CYAN, BLUE, YELLOW].includes(loadedCode(map, tube(false), r)));
});

test('colours reach the screen as the machine had them', () => {
  const aces = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
  for (const hex of [INK.red, INK.cyan, INK.blue, INK.yellow, INK.white, INK.black]) {
    emit(hex).forEach((c, i) => {
      const shown = Math.pow(aces(c * 1.05), 1 / 2.2) * 255;
      assert.ok(Math.abs(shown - parseInt(hex.substr(1 + i * 2, 2), 16)) < 2, `${hex} channel ${i}: ${shown}`);
    });
  }
  assert.equal(Object.keys(INK).length, 15);
});

test('its own letters cover every text the screen and the control print', () => {
  const texts = [REQUEST.replace(/\r\n/g, ''), 'Bytes: GET /jose', 'R Tape loading error, 0:1', '0 OK, 0:1', 'LOAD ""', 'VOLUMEN VOLUME << 0123456789%'];
  for (const c of texts.join('')) assert.ok(hasGlyph(c), `missing ${JSON.stringify(c)}`);
  for (const c of 'AgpqyjM0') for (const [x, y] of pixels(c)) assert.ok(x >= 0 && x < 8 && y >= 0 && y < 8);
  assert.deepEqual(typed(TEXT_BYTES.length).slice(0, 4), REQUEST.split('\r\n').slice(0, 4));
});

test('the sound follows what is on screen', () => {
  const at = (u, value) => mixAt(u, stateAt(u, value === undefined ? null : { at: 7, value, by: 'visitor' }));
  assert.ok(at(3).pilot > 0 && at(3).data === 0);
  assert.ok(at(9, 60).data > 0 && at(9, 60).pilot === 0);
  assert.ok(at(9, 75).data > at(9, 45).data);
  assert.ok(at(9, 95).drive > 4 && at(9, 60).drive === 1);
  const fail = plan(7, 15).fail;
  assert.deepEqual([at(fail + 0.5, 15).data, at(fail + 0.5, 15).pilot], [0, 0]);
  assert.ok(at(plan(7, 15).rewind + 0.3, 15).whir > 0);
  assert.deepEqual([at(16, 60).pilot, at(16, 60).data], [0, 0]);
});

test('the volume control never paints red: its moving bars would count as red flashes', () => {
  for (const level of [10, 60, 95]) {
    const used = new Set();
    const g = { clearRect() {}, fillRect() { used.add(this.fillStyle); }, fillStyle: '' };
    drawMeter(g, { level, phase: 'pilot', counter: 0 }, 'es');
    for (const colour of [INK.red, INK.brightRed]) assert.ok(!used.has(colour), `${colour} at ${level}%`);
  }
});

test('nothing is recorded before the volume control can be seen', () => {
  const { cue } = createScene({ THREE: { Vector3: class {}, PerspectiveCamera: class {}, Quaternion: class {} }, anchor: [0, 0, 0], group: {} });
  assert.equal(cue.strict, true);
  assert.ok(cue.from >= METER_FROM, `${cue.from} against ${METER_FROM}`);
});

test('a narrower frame keeps the whole width that was composed, and a wider one is left alone', () => {
  const width = (fov, aspect) => Math.tan((fov * Math.PI) / 360) * aspect;
  for (const aspect of [16 / 10, 4 / 3, 5 / 4]) assert.ok(Math.abs(width(widen(42, 16 / 9, aspect), aspect) - width(42, 16 / 9)) < 1e-9);
  assert.equal(widen(42, 16 / 9, 2.16), 42);
});

test('the screen rises once and then stays where it is, so that its stripes never drift', () => {
  const at = (x) => ({ screen: [x, 0, -6, 9], cube: [x, 0, 0] });
  const set = { title: at(1), load: at(2) };
  const where = (u) => composition(set, u).screen[0];
  assert.equal(where(2), 1);
  for (const u of [5.3, 9, 12, 15]) assert.equal(where(u), 2);
});

test('the packet waits for the title to start leaving before it moves aside', () => {
  const at = (x) => ({ screen: [x, 0, -6, 9], cube: [x, 0, 0] });
  const where = (u) => composition({ title: at(0), load: at(4) }, u).cube[0];
  assert.equal(where(3.3), 0);
  assert.equal(where(5.8), 4);
});

test('the walls carry the tone, then each line of the request as the screen gets to it, then the rest', () => {
  const p = plan(9.6, 60);
  assert.equal(waveAt(9, p).to, -1);
  assert.deepEqual([waveAt(p.first.data, p).to, waveAt(p.first.data, p).hit], [0, true]);
  assert.equal(waveAt(15, p).to, LINE_STARTS[3]);
  assert.equal(LINE_STARTS.length, 4);
});

test('a tape that fails takes its wave back when it is rewound', () => {
  const p = plan(7, 15);
  assert.equal(waveAt(p.rewind - 0.1, p).to, 0);
  assert.equal(waveAt(p.rewind + 0.1, p).to, -1);
  assert.equal(waveAt(15, p).to, LINE_STARTS[3]);
});

test('the command is typed key by key and is whole before a load can start', () => {
  assert.equal(stateAt(4.4, null).keys, 0);
  assert.equal(stateAt(5, null).keys, 5);
  assert.equal(stateAt(AUTO, null).keys, COMMAND.length);
});

test('the machine room stands one piece to a block, and has the drives of the next stage', () => {
  for (const portrait of [false, true]) {
    const list = pieces(portrait, 368);
    assert.equal(list.length, 368);
    assert.equal(list.filter((m) => m.kind === REEL_KIND).length, 2 * 12);
    assert.deepEqual(list, pieces(portrait, 368));
  }
});

test('the bytes of a good load leave from the rim of the screen and end on the walls', () => {
  const screen = [0.2, 0.85, -6, 6.2];
  for (const portrait of [false, true]) {
    for (let i = 0; i < FLYING; i++) {
      const [x, y, z] = pixelAt(i, 0, 0, screen, portrait);
      // on the border, never over the picture
      const out = Math.max(Math.abs(x - screen[0]) / (screen[3] * 0.5), Math.abs(y - screen[1]) / (screen[3] * 0.375));
      assert.ok(Math.abs(out - 1.02) < 1e-9 && z > screen[2]);
      const end = pixelAt(i, 0, 9, screen, portrait);
      assert.ok(Math.hypot(end[0], end[1]) > 3 && end[2] > z);
    }
  }
});

test('with the screen up, packet, screen and control stand on one axis of a wide picture', () => {
  for (const name of ['wide', 'low']) {
    const { screen, cube, meter, size } = composition(SHOTS[name], 8);
    // (each at its own depth: compared as seen from the eye)
    const seen = (x, z) => (x - 0.5) / (10 - z);
    assert.ok(Math.abs(seen(cube[0], cube[2]) - seen(meter[0], meter[2])) < 1e-9);
    assert.ok(Math.abs(seen(cube[0], cube[2]) - seen(screen[0], screen[2])) < 0.01);
    assert.ok(cube[1] > meter[1] && size < 1);
  }
});

test('on a wide picture the screen, the packet, the control and the cassette have places apart', () => {
  for (const [width, height] of [[1920, 1080], [1280, 720], [1280, 600], [1024, 768], [844, 390], [667, 375]]) {
    const px = landscape({ width, height, top: 60, bottom: height - (height <= 520 ? 60 : 80) });
    const box = ({ x, y, w }, ratio) => [x - w / 2, y - (w * ratio) / 2, x + w / 2, y + (w * ratio) / 2];
    const things = {
      screen: box(px.screen, SCREEN_RATIO), meter: box(px.meter, METER_RATIO), cassette: box(px.cassette, 102 / 160),
      cube: [px.cube.x - px.cube.r, px.cube.y - px.cube.r, px.cube.x + px.cube.r, px.cube.y + px.cube.r],
    };
    const names = Object.keys(things);
    for (let i = 0; i < names.length; i++) {
      const a = things[names[i]];
      assert.ok(a[0] >= 0 && a[1] >= 0 && a[2] <= width && a[3] <= height, `${names[i]} out at ${width}x${height}`);
      for (const other of names.slice(i + 1)) {
        const b = things[other];
        assert.ok(Math.min(a[2], b[2]) <= Math.max(a[0], b[0]) || Math.min(a[3], b[3]) <= Math.max(a[1], b[1]), `${names[i]} on ${other} at ${width}x${height}`);
      }
    }
    assert.ok(px.screen.w >= width * 0.3);
  }
});

test('the bytes read set off when the load is done and are all in the packet before leaving', () => {
  for (const level of [60, 15]) {
    const p = plan(7, level);
    const way = homewards(p);
    assert.ok(way.from > (p.ok ? p.first : p.second).end && way.from + way.over + 0.75 <= 16.01);
  }
  assert.equal(homewards(null), null);
  assert.deepEqual(charAt(0), [0.1 + (0.8 * 4) / 256, 0.1 + (0.8 * 28) / 192]);
});
