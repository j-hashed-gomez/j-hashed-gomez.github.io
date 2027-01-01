import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatter } from '../core/matter.js';

test('a second draw of the matter, as a scene makes one, is not taken for the first world', () => {
  assert.equal(createMatter().uniforms.uGrammar.value, -1);
});
