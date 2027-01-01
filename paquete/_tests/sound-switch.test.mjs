import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoundSwitch, GESTURES } from '../core/sound-switch.js';

// A browser that lets the sound run at once, or only at a gesture it accepts.
function setup({ allowed = false, frozen = false, kept = null, accepts = () => true } = {}) {
  let gesture = null;
  const calls = [];
  const audio = {
    on: false,
    live: false,
    get running() { return this.on && this.live; },
    start() { calls.push('start'); this.on = true; this.live = allowed; },
    toggle() { calls.push('toggle'); this.on = !this.on; if (this.on) this.live = allowed || !!gesture && accepts(gesture); },
    unlock() { calls.push('unlock'); this.live = accepts(gesture); },
  };
  const store = { value: kept, get() { return this.value; }, set(v) { this.value = v; } };
  const shown = [];
  const sound = createSoundSwitch(audio, { frozen, store, show: (s) => shown.push(s) });
  const act = (type, more = {}) => { gesture = { type, ...more }; sound.gesture(gesture); };
  return { sound, audio, store, shown, calls, act };
}
const onButton = { target: { closest: (s) => (s === '#btn-sound' ? {} : null) } };

test('on by default: it starts with the journey where the browser allows it', () => {
  const { sound, shown, store } = setup({ allowed: true });
  sound.start();
  assert.equal(sound.state, 'on');
  assert.deepEqual(shown, ['on']);
  assert.equal(store.value, null, 'nothing is kept that the visitor did not choose');
});

test('refused by the browser it waits, and comes in at the first gesture it accepts', () => {
  const { sound, act, calls } = setup({ accepts: (e) => e.type === 'click' });
  act('click');
  assert.deepEqual(calls, [], 'nothing before the journey has begun');
  sound.start();
  assert.equal(sound.state, 'waiting');
  act('pointerdown');
  assert.equal(sound.state, 'waiting');
  const before = calls.length;
  act('pointerdown', { pointerType: 'touch' });
  assert.equal(calls.length, before, 'a finger going down is not yet a tap');
  act('click');
  assert.equal(sound.state, 'on');
  const n = calls.length;
  act('click');
  assert.equal(calls.length, n, 'once it sounds, gestures are left alone');
  assert.ok(!GESTURES.some((type) => /wheel|scroll|move/.test(type)));
});

test('muting is kept, and the gesture that mutes does not start it', () => {
  for (const muting of [['keydown', { key: 'm' }], ['keydown', { key: 'M' }], ['pointerdown', onButton], ['touchend', onButton], ['keydown', { key: ' ', ...onButton }]]) {
    const { sound, act, calls, store } = setup();
    sound.start();
    act(...muting);
    assert.ok(!calls.includes('unlock'), muting[0]);
    sound.toggle();
    assert.equal(sound.state, 'off');
    assert.equal(store.value, 'off');
    act('click');
    assert.equal(sound.state, 'off');
    assert.ok(!calls.includes('unlock'));
  }
});

test('muted on an earlier visit, or before the journey began: no audio is started', () => {
  const again = setup({ allowed: true, kept: 'off' });
  again.sound.start();
  again.act('click');
  assert.equal(again.sound.state, 'off');
  assert.deepEqual(again.calls, []);
  again.sound.toggle();
  assert.equal(again.sound.state, 'on');
  assert.equal(again.store.value, 'on');

  const early = setup({ allowed: true });
  early.sound.toggle();
  early.sound.start();
  assert.equal(early.sound.state, 'off');
  assert.deepEqual(early.calls, []);
});

test('a frozen picture has no sound and no audio, whatever is pressed', () => {
  const { sound, act, calls, store } = setup({ allowed: true, frozen: true });
  sound.start();
  act('click');
  sound.toggle();
  assert.equal(sound.state, 'off');
  assert.deepEqual(calls, []);
  assert.equal(store.value, null);
});
