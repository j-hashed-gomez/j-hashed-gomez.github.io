// The image of stage 7: run with the rest, node --test paquete/_tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { LAYERS, IMAGE_DIGEST, sha256, manifest, schedule, picksOf, landings, runsAt, free, needAt, pose, station, failure, held, accepted, AUTO_FIRST, CUE_FROM, FLIGHT, EJECT, LAST, LEAVE, GRACE, tooLate } from '../scenes/07-openshift.plan.js';
import { buildPieces, cityTargets, GONE } from '../scenes/07-openshift.js';
import { buildings, blocks, trio } from '../scenes/08-city.layout.js';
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
    for (const e of events) assert.ok(e.at <= LAST + GRACE + 1e-9, `sets off at ${e.at}`);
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
  const decision = { value: 212, at: 5.8, tries: [3, 5.2, 5.8] };
  assert.deepEqual(packetAt(6, { place: decision }).image, { picks: [2, 1, 2] });
  assert.equal(packetAt(6).image, undefined);
  for (const stage of [7, 8, 9]) assert.deepEqual(packetAt(stage, { place: decision }).image, { picks: [2, 1, 2] }, `stage ${stage + 1}`);
  assert.equal(packetAt(5, { place: decision }).image, undefined);
  assert.deepEqual(packetAt(6, { place: decision }).bytes, packetAt(6).bytes);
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

test('coming in the pieces are stage 6\'s boxes, going out they end as stage 8\'s buildings', () => {
  const ctx = { index: 6, anchor: ANCHORS[6].slice() };
  const pieces = buildPieces(ctx);
  const frames = makeForm(ctx.anchor, 'orbit', 106);
  WORLDS.layers.build(frames, ctx);
  frames.finish();
  const boxes = (pos, size) => {
    const out = [];
    for (let i = 0; i < MATTER; i++) if (size[i * 3]) out.push([...pos.subarray(i * 3, i * 3 + 3), ...size.subarray(i * 3, i * 3 + 3)].join());
    return out.sort();
  };
  assert.deepEqual(boxes(pieces.aFrame, pieces.aFrameS), boxes(frames.pos, frames.scale));

  // one piece for every floor of the three replicas and every block of the city, no more
  const list = buildings();
  const targets = cityTargets(false);
  assert.equal(targets.length, blocks(list).length + trio(false).reduce((n, t) => n + t.floors, 0));
  assert.ok(targets.length <= MATTER);
  const next = ANCHORS[7];
  const wanted = targets.map((t) => [...Float32Array.of(next[0] + t.x, next[1] + t.y, next[2] + t.z, t.w, t.h, t.d)].join()).sort();
  assert.deepEqual(boxes(pieces.aCity, pieces.aCityS), wanted);
  // all are standing before stage 8 wakes its city over them, 1.15 s into its stage
  let last = 0;
  for (let i = 0; i < MATTER; i++) {
    if (!pieces.aCityS[i * 3]) continue;
    const go = pieces.aCityI[i * 3 + 2];
    assert.ok(go >= GONE[pieces.aDrop[i * 4 + 3]] - 1e-5, 'leaves with or after its layer');
    last = Math.max(last, go);
  }
  assert.ok(last + 1.2 + 1.2 < STAGES[6].dur + 1.15, `last one stands at ${last + 2.4}`);
});

// F1: pick base and runtime, go back to before the second, pick again
test('after a rewind the discarded picks are gone', () => {
  const full = { value: 12, at: 5, tries: [3.5, 5] };
  assert.equal(held(full), '12');
  // the engine keeps the value and drops the times still to come
  assert.equal(held({ value: 12, at: 3.5, tries: [3.5] }), '1');
  assert.equal(held({ value: 3, at: 3.5 }), '3');
  assert.equal(held(null), '');
  const again = { value: Number(`${held({ value: 12, at: 3.5, tries: [3.5] })}5`), at: 3.9, tries: [3.5, 3.9] };
  assert.deepEqual(picksOf(again), [{ id: 1, at: 3.5 }, { id: 5, at: 3.9 }]);
  const events = schedule(picksOf(again));
  assert.deepEqual(events.filter((e) => e.by === 'visitor').map((e) => [e.id, e.ok]), [[1, true], [5, false]]);
});

test('the record keeps only the picks that were tried', () => {
  // the second comes while the first wrong one is still out
  const decision = { value: 43, at: 3.6, tries: [3, 3.6] };
  assert.deepEqual(accepted(decision), [4]);
  assert.deepEqual(accepted({ value: 3, at: undefined }), [3]);
});

// F3: a file is in the image before anything reads it
test('the build is a valid one: requirements are copied before they are installed', () => {
  const lines = LAYERS.map((l) => l.bytes).join('').split('\n').filter(Boolean);
  const copy = lines.findIndex((l) => /^COPY requirements\.txt /.test(l));
  const pip = lines.findIndex((l) => /pip3 install -r \/app\/requirements\.txt/.test(l));
  assert.ok(lines[0].startsWith('FROM '));
  assert.ok(copy > 0 && pip > copy);
  assert.ok(lines.findIndex((l) => l.startsWith('RUN microdnf install python38')) < pip);
  assert.ok(lines.findIndex((l) => l.startsWith('COPY server.py')) < lines.findIndex((l) => l.startsWith('CMD')));
});

// F4: each error is the one for what is missing at that point
test('every wrong pick fails as the real tool would', () => {
  const say = (picked, needed) => `${failure(picked, needed).state} | ${failure(picked, needed).text}`;
  for (const p of [2, 3]) assert.match(say(p, 1), /^Build · Failed \| .*\/bin\/sh: no such file/);
  assert.match(say(3, 2), /^Build · Failed \| .*pip3: command not found/);
  // the application layer sets no command of its own
  assert.match(say(4, 1), /^CreateContainerError \| Error: no command specified/);
  for (const n of [2, 3]) assert.match(say(4, n), /^CrashLoopBackOff \| .*Completed · Exit Code: 0/);
  for (const n of [1, 2]) assert.match(say(5, n), /"python3": executable file not found/);
  for (const n of [3, 4]) assert.match(say(5, n), /can't open file '\/app\/server\.py'/);
  for (let p = 2; p <= 5; p++) for (let n = 1; n < p; n++) assert.doesNotMatch(say(p, n), /yaml/);
});

// the order can be read from the shapes
test('each layer is narrower than the one it sits on', () => {
  for (let i = 1; i < LAYERS.length; i++) assert.ok(LAYERS[i].outer < LAYERS[i - 1].outer - 0.25);
});

// N3: a correcting tap must have time
test('after a wrong layer nothing leaves by itself for a second', () => {
  for (let at = CUE_FROM; at <= LAST; at += 0.05) {
    const events = schedule([{ id: 5, at }]);
    const wrong = events.find((e) => !e.ok);
    if (!wrong) continue;
    const next = events[events.indexOf(wrong) + 1];
    assert.ok(next.at >= wrong.at + EJECT + 1, `jam at ${at.toFixed(2)}, next at ${next.at.toFixed(2)}`);
    assert.ok(next.at <= LAST + GRACE);
    assert.ok(runsAt(events) < LEAVE - 0.9, `jam at ${at.toFixed(2)}: READY must still be seen`);
  }
});

test('a wrong layer is offered only while it can still be tried', () => {
  for (let at = 2.4; at < 9.2; at += 0.05) {
    const before = schedule([]);
    const need = needAt(before, at);
    if (need === 5 || !free(before, at)) continue;
    const tried = schedule([{ id: 5, at }]).some((e) => !e.ok);
    // (schedule may also refuse it as too soon after the last one)
    if (tooLate(before, at)) assert.ok(!tried, `hidden but tried at ${at.toFixed(2)}`);
    else assert.ok(tried || before.some((e) => at >= e.at - 0.001 && at < e.at + 0.4), `offered but not tried at ${at.toFixed(2)}`);
  }
});

test('a second wrong layer after a jam is still tried', () => {
  const events = schedule([{ id: 4, at: 3 }, { id: 5, at: 5.4 }]);
  assert.deepEqual(events.filter((e) => !e.ok).map((e) => e.id), [4, 5]);
});
