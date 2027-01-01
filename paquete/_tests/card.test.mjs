import test from 'node:test';
import assert from 'node:assert/strict';
import { cardAt, CARD_FROM } from '../core/ui.js';
import { STAGES } from '../core/timeline.js';

test('the card of stage 5 is read for four seconds, across the change of stage', () => {
  const dur = STAGES[4].dur;
  let full = 0, last = 0;
  for (let n = 0; n < (dur + 3) * 100; n++) {
    const u = n / 100;
    const at = u < dur ? cardAt(4, u) : cardAt(5, u - dur);
    if (at.i === 4 && at.v > 0.999) full += 0.01;
    // room for it is given back little by little, never in one frame
    const k = at.i === 4 ? at.k : 0;
    assert.ok(Math.abs(k - last) < 0.05, `room jumps at ${u}`);
    last = k;
  }
  assert.ok(full >= 4, `${full.toFixed(2)} s`);
  assert.equal(CARD_FROM[4], 13.5);
});

test('other stages start with no card carried into them', () => {
  for (const i of [0, 1, 2, 3, 4, 6, 7, 8]) assert.equal(cardAt(i, 0).i, i);
});
