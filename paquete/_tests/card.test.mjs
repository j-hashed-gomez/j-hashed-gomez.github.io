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

test('every stage keeps the card times of its scene', () => {
  // [comes in, is gone]: stages 1 to 3 as in phase 3, 4 and 5 as in phase 4, the rest as published
  const times = STAGES.map((stage, i) => {
    let first = null, last = null;
    for (let n = 0; n <= (stage.dur + 1) * 100; n++) {
      const at = cardAt(i, n / 100);
      if (at.i === i && at.v > 0) { first ??= (n - 1) / 100; last = (n + 1) / 100; }
    }
    return [first, last];
  });
  assert.deepEqual(times, [[12, 16.8], [11.2, 14.8], [11.4, 16.8], [11.6, 15.6], [13.5, 18.4], [15.4, 19.8], [8, 13.8], [2.8, 10], [7, 12.8], [2.6, 7.8]]);
});

test('the room held for a card is given back little by little at the change from stage 7', async () => {
  const fs = await import('node:fs');
  // what the scene asks for ends early enough for the fade of the room to finish in the stage
  const scene = fs.readFileSync(new URL('../scenes/07-openshift.js', import.meta.url), 'utf8');
  const [, latest, until] = scene.match(/card: \[Math\.min\(run \+ 0\.7, ([\d.]+)\), ([\d.]+)\]/);
  assert.ok(+until + 0.9 <= STAGES[6].dur + 1e-9);
  let full = 0;
  for (let n = 0; n < STAGES[6].dur * 100; n++) if (cardAt(6, n / 100, [+latest, +until]).v > 0.999) full += 0.01;
  assert.ok(full >= 4, `${full.toFixed(2)} s`);
});
