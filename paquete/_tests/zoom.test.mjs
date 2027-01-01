import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, limitAt, createZoom, applyLens } from '../core/zoom.js';
import { readParams } from '../core/params.js';
import { locate, STAGES, STARTS } from '../core/timeline.js';
import { STRINGS } from '../core/i18n.js';

const run = (z, seconds, limit) => { for (let n = 0; n < seconds * 60; n++) z.step(1 / 60, limit); };

test('every scene has its limit, and a transition eases it back to 1', () => {
  assert.equal(LIMITS.length, STAGES.length);
  assert.ok(LIMITS.every((v) => v >= 1 && v <= 3));
  assert.equal(limitAt(locate(STARTS[3] + 8)), LIMITS[3]);
  let before = LIMITS[3];
  for (let t = STARTS[4] - 3.6; t < STARTS[4] + 1.6; t += 1 / 30) {
    const now = limitAt(locate(t));
    assert.ok(now <= before + 1e-9 && before - now < 0.25, `steps at ${t.toFixed(2)}`);
    before = now;
  }
  assert.equal(before, 1);
});

test('the point under the pointer stays under it, and the picture never leaves its frame', () => {
  const z = createZoom();
  const at = [0.4, -0.3];
  z.by(2, at);
  for (let n = 0; n < 90; n++) {
    z.step(1 / 60, 3);
    const v = z.view(3);
    // the point of the composed picture that was there at 1 is still there
    assert.ok(Math.abs((at[0] - v.x) * v.z - at[0]) < 1e-6 && Math.abs((at[1] - v.y) * v.z - at[1]) < 1e-6);
  }
  assert.ok(Math.abs(z.level - 2) < 1e-6);
  z.pan(-50, 50);
  const v = z.view(3);
  assert.ok(Math.abs(v.x) <= 1 - 1 / v.z + 1e-9 && Math.abs(v.y) <= 1 - 1 / v.z + 1e-9);
  z.by(0.1, [1, 1]);
  run(z, 2, 3);
  const out = z.view(3);
  assert.ok(out.z === 1 && out.x === 0 && out.y === 0);
});

test('it settles without overshooting, and a limit that falls takes it back for good', () => {
  const z = createZoom();
  z.by(9, [0, 0], { limit: 3 });
  let most = 1;
  for (let n = 0; n < 120; n++) { z.step(1 / 60, 3); assert.ok(z.level >= most - 1e-9); most = z.level; }
  assert.ok(most <= 3 + 1e-9 && most > 2.99);
  assert.equal(z.view(1.5).z, 1.5);
  run(z, 2, 1);
  run(z, 1, 3);
  assert.equal(z.level, 1);
});

test('at 1 the projection is not touched, and the URL gives a level and a point', () => {
  applyLens(null, { z: 1, x: 0, y: 0 });
  const p = readParams('?t=63&zoom=2.5&focus=0.7,0.4');
  assert.deepEqual([p.zoom, p.focus], [2.5, [0.7, 0.4]]);
  assert.deepEqual([readParams('?zoom=0.2').zoom, readParams('').zoom, readParams('').focus], [1, 1, [0.5, 0.5]]);
});

test('the words that explain the controls say zoom and how to move, in both languages', () => {
  for (const lang of ['es', 'en']) {
    const s = STRINGS[lang];
    for (const key of ['move', 'moveTouch', 'zoomWhat', 'zoomWhatTouch']) assert.match(s[key], /zoom/i, `${lang} ${key}`);
    assert.match(s.zoomWhat, /←/);
    assert.ok(s.zoomMove && s.zoomMoveTouch && s.zoomReset);
  }
});
