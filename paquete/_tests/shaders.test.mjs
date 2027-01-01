// What a shader may not do, whatever one graphics card forgives: these read every GLSL text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const shaders = ['scenes', 'core'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))
  .map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')])
  .filter(([, text]) => /gl_(Position|FragColor)|\/\* glsl \*\//.test(text));

// the arguments of the call that opens just before `i`
function args(s, i) {
  const out = [];
  for (let k = i, depth = 0, from = i; k < s.length; k++) {
    if ('({'.includes(s[k])) depth++;
    else if (')}'.includes(s[k])) {
      if (!depth) return [...out, s.slice(from, k)].map((a) => a.trim());
      depth--;
    } else if (s[k] === ',' && !depth) { out.push(s.slice(from, k)); from = k + 1; }
  }
  return out;
}

// step(0, x) * exp(-x * k) is 0 times infinity, no number at all, once x is far below 0: on
// an AMD card the Monolith's pieces were not drawn for a third of the scene.
test('no shader hides an exponential that can overflow behind a step', () => {
  for (const [file, text] of shaders) {
    for (const line of text.split('\n')) {
      for (const m of line.matchAll(/(?<![.\w])step\(0\.0, /g)) {
        const x = args(line, m.index + 5)[1];
        if (x === undefined) continue;
        assert.ok(!line.includes(`exp(-${x} * `) && !line.includes(`exp(-(${x}) * `), `${file}: ${line.trim()}`);
      }
    }
  }
});

test('no shader takes the power of what can be below nothing', () => {
  for (const [file, text] of shaders) {
    for (const m of text.matchAll(/(?<![.\w])pow\(/g)) {
      const [base, exponent] = args(text, m.index + 4);
      if (/^(2|4|6|8)\.0$/.test(exponent) && !base.startsWith('pow(')) assert.match(base, /^(abs|max|clamp|fract|smoothstep)\(/, `${file}: pow(${base}, ${exponent})`);
      if (/^1\.0 - /.test(base)) assert.fail(`${file}: pow(${base}, ${exponent}) can be a hair below 0`);
    }
  }
});
