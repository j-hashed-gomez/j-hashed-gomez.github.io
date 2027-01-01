import test from 'node:test';
import assert from 'node:assert/strict';

// just enough of a page: listeners on the window, and targets that may be a route tick
const heard = {};
globalThis.addEventListener = (type, fn) => { (heard[type] ??= []).push(fn); };
const { createInput } = await import('../core/input.js');
const calls = [];
createInput({ addEventListener() {} }, {
  act: () => calls.push('act'), scrub: () => calls.push('scrub'), step() {}, jump() {},
  zoom: () => calls.push('zoom'), pan: () => calls.push('pan'),
});
let consoleOpen = false;
globalThis.document = { querySelector: () => (consoleOpen ? {} : null) };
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

test('with the console open the wheel neither zooms nor moves the journey, Shift or not', () => {
  const turn = (extra) => fire('wheel', { target: page, deltaX: 0, deltaY: 100, deltaMode: 0, ...extra });
  consoleOpen = true;
  calls.length = 0;
  turn();
  turn({ shiftKey: true });
  turn({ deltaX: 200 });
  assert.deepEqual(calls, []);
  consoleOpen = false;
  turn();
  turn({ shiftKey: true });
  assert.deepEqual(calls, ['zoom', 'scrub']);
});
