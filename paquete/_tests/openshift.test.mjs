// The image of stage 7: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  LAYERS, IMAGE_DIGEST, sha256, manifest, schedule, picksOf, landings, runsAt, free, needAt, pose, station, failure,
  AUTO_FIRST, CUE_FROM, FLIGHT, EJECT, LAST, LEAVE,
} from '../scenes/07-openshift.plan.js';
import { buildPieces } from '../scenes/07-openshift.js';
import { packetAt } from '../core/packet.js';
import { readParams } from '../core/params.js';
import { makeForm, MATTER } from '../core/form.js';
import { WORLDS } from '../scenes/worlds.js';
import { ANCHORS } from '../core/path.js';
import { STAGES, OUT } from '../core/timeline.js';

const node = (b) => createHash('sha256').update(b).digest('hex');

test('every digest shown is the SHA-256 of bytes the page has', () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 500]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 0xff);
    assert.equal(sha256(bytes), node(bytes), `length ${length}`);
  }
  for (const l of LAYERS) assert.equal(l.digest, node(l.bytes));
  assert.equal(IMAGE_DIGEST, node(manifest()));
  assert.notEqual(node(manifest([2, 1, 3, 4, 5])), IMAGE_DIGEST);
});

const seated = (events) => events.filter((e) => e.ok).map((e) => e.id);

test('left alone it places the five in order and runs before it is left', () => {
  const events = schedule();
  assert.deepEqual(seated(events), [1, 2, 3, 4, 5]);
  assert.equal(events[0].at, AUTO_FIRST);
  assert.ok(runsAt(events) < LEAVE - 1.5);
  assert.ok(LEAVE < STAGES[6].dur - OUT + 0.2);
});

test('whatever is picked, and whenever, nobody can lose', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 400; n++) {
    const picks = Array.from({ length: Math.floor(rand() * 9) }, () => ({ id: 1 + Math.floor(rand() * 5), at: CUE_FROM + rand() * 9 }))
      .sort((a, b) => a.at - b.at);
    const events = schedule(picks);
    assert.deepEqual(seated(events), [1, 2, 3, 4, 5]);
    for (const e of events) assert.ok(e.at <= LAST + 1e-9, `sets off at ${e.at}`);
    for (let i = 1; i < events.length; i++) assert.ok(events[i].at >= events[i - 1].at + (events[i - 1].ok ? 0.4 : EJECT) - 1e-9);
    assert.ok(runsAt(events) < LEAVE - 0.9, `runs at ${runsAt(events)}`);
  }
});

test('a wrong layer fails with what is really missing, goes back, and is put right', () => {
  const events = schedule([{ id: 4, at: 3.5 }]);
  assert.deepEqual([events[0].id, events[0].ok, events[0].need], [4, false, 1]);
  assert.deepEqual([events[1].id, events[1].ok, events[1].by], [1, true, 'auto']);
  assert.match(failure(3, 2).text, /pip3: command not found/);
  assert.equal(failure(3, 2).state, 'Build · Failed');
  assert.equal(failure(5, 4).state, 'CrashLoopBackOff');
  // it never seats, and ends where it waited
  const during = pose(4, 3.5 + FLIGHT + 0.2, events, false, true);
  assert.equal(during.seated, false);
  assert.ok(during.y > LAYERS[0].y0 + 0.4);
  const home = pose(4, 3.5 + EJECT + 0.01, events, false, true);
  assert.deepEqual([home.x, home.z], [station(4, false).x, station(4, false).z]);
});

test('the visitor\'s order is read from the URL and recorded in the packet', () => {
  const d = readParams('?d=place7:2@3,place7:21@6,place7:212@7.5').decisions.place7;
  assert.deepEqual(picksOf({ value: d.value, at: d.tries.at(-1), tries: d.tries }), [{ id: 2, at: 3 }, { id: 1, at: 6 }, { id: 2, at: 7.5 }]);
  assert.deepEqual(picksOf({ value: 123, at: 3 }), [{ id: 1, at: 3 }, { id: 2, at: 4.5 }, { id: 3, at: 6 }]);
  assert.deepEqual(packetAt(6, { place: 212 }).image, { picks: [2, 1, 2] });
  assert.equal(packetAt(6).image, undefined);
  assert.deepEqual(packetAt(6, { place: 212 }).bytes, packetAt(6).bytes);
});

test('one attempt at a time', () => {
  const events = schedule([{ id: 1, at: 3.5 }]);
  assert.equal(free(events, 2), false);
  assert.equal(free(events, 3.6), false);
  // the next may be sent while one is still in the air
  assert.equal(free(events, 4.0), true);
  assert.equal(free(events, 3.5 + FLIGHT + 0.1), true);
  assert.equal(needAt(events, 3.4), 1);
  assert.equal(needAt(events, 4.5), 2);
  assert.equal(landings(events).length, 5);
  assert.equal(free(events, LAST + 0.1), false);
});

test('the pieces are the shared matter at both ends', () => {
  const ctx = { index: 6, anchor: ANCHORS[6].slice() };
  const pieces = buildPieces(ctx);
  const frames = makeForm(ctx.anchor, 'orbit', 106);
  WORLDS.layers.build(frames, ctx);
  frames.finish();
  const city = makeForm(ANCHORS[7], 'windows', 107);
  WORLDS.city.build(city, ctx);
  city.finish();
  // every floor is the box of the same index, so that its windows are the same ones
  assert.deepEqual(pieces.aCity, city.pos);
  assert.deepEqual(pieces.aCityS, city.scale);
  assert.deepEqual(pieces.aCityC, city.color);
  const boxes = (pos, size) => {
    const out = [];
    for (let i = 0; i < MATTER; i++) if (size[i * 3]) out.push([...pos.subarray(i * 3, i * 3 + 3), ...size.subarray(i * 3, i * 3 + 3)].join());
    return out.sort();
  };
  assert.deepEqual(boxes(pieces.aFrame, pieces.aFrameS), boxes(frames.pos, frames.scale));
});
