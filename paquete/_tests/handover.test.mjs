import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from '../lib/three.module.min.js';
import { keepInFrame, handoverWeight } from '../scenes/01-02.handover.js';

const camera = () => {
  const c = new THREE.PerspectiveCamera(40, 1.6, 0.3, 100);
  c.position.set(0, 0, 10);
  return c;
};
const seen = (c, p) => new THREE.Vector3(...p).project(c);

test('a cube past the right or top edge is brought back whole during the change', () => {
  const c = camera();
  for (const at of [[6, 0, 0], [0, 4, 0], [-9, -5, 0]]) {
    const move = keepInFrame(c, at, { x: 0, y: 0 }, 19);
    const p = seen(c, at.map((v, i) => v + move[i]));
    const halfH = 10 * Math.tan((20 * Math.PI) / 180);
    assert.ok(Math.abs(p.x) + 1.6 / (halfH * 1.6) <= 0.99, `x ${p.x}`);
    assert.ok(Math.abs(p.y) + 1.6 / halfH <= 0.99, `y ${p.y}`);
  }
});

test('it leaves alone a cube already in frame, and every instant outside the change', () => {
  assert.deepEqual(keepInFrame(camera(), [0, 0, 0], { x: 0, y: 0 }, 19), [0, 0, 0]);
  for (const t of [0, 10, 17.6, 21.2, 32.4, 100]) {
    assert.equal(handoverWeight(t), 0);
    assert.deepEqual(keepInFrame(camera(), [20, 20, 0], { x: 0, y: 0 }, t), [0, 0, 0]);
  }
});

// The job card is shared by every stage: a scene that moves it must name its own.
test('no scene styles the shared job card outside its own stage', () => {
  const dir = path.resolve(import.meta.dirname, '..', 'scenes');
  for (const file of fs.readdirSync(dir)) {
    for (const rule of fs.readFileSync(path.join(dir, file), 'utf8').match(/#card\b[^{};]*\{/g) ?? []) {
      assert.match(rule, /^#card\[data-stage="\d+"\]/, `${file}: ${rule}`);
    }
  }
});
