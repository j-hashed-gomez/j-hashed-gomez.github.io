import test from 'node:test';
import assert from 'node:assert/strict';

// just enough of a page: listeners on the window, and targets that may be a route tick
const heard = {};
globalThis.addEventListener = (type, fn) => { (heard[type] ??= []).push(fn); };
const { createInput } = await import('../core/input.js');
const calls = [];
createInput({ addEventListener() {} }, { act: () => calls.push('act'), scrub() {}, step() {}, jump() {} });
const tick = { blurred: 0, blur() { this.blurred++; }, closest: (s) => (s === '.scrolls' ? null : tick) };
const page = { closest: () => null };
const fire = (type, event) => heard[type].forEach((fn) => fn({ preventDefault() {}, ...event }));

test('a tick the focus was handed to does not take Space or Enter: they act', () => {
  for (const key of [' ', 'Enter']) {
    fire('keydown', { key: ' ', target: page });
    fire('focusin', { target: tick });
    calls.length = 0;
    const before = tick.blurred;
    fire('keydown', { key, target: tick });
    assert.deepEqual(calls, ['act']);
    assert.equal(tick.blurred, before + 1);
  }
});

test('a tick the visitor tabbed to keeps its keys', () => {
  fire('keydown', { key: 'Tab', target: page });
  fire('focusin', { target: tick });
  calls.length = 0;
  const before = tick.blurred;
  fire('keydown', { key: 'Enter', target: tick });
  assert.deepEqual(calls, []);
  assert.equal(tick.blurred, before);
});
