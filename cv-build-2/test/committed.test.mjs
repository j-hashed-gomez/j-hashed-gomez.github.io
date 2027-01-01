// Nothing committed here may point at the machine it was made on.
//   node --test cv-build-2/test/committed.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { AT_ROOT, OUT } from '../build.mjs';

const root = fileURLToPath(OUT);
// at the root, only what came from the CV: the rest of the site is not this test's business
const OURS = ['_cv', 'assets', 'es', 'index.html', 'resume.html', 'sitemap.xml'];
const LOCAL = /127\.\d+\.\d+\.\d+|\blocalhost\b|\b0\.0\.0\.0\b|\[::1\]|\b192\.168\.\d|file:\/\/|\/home\/\w|\/tmp\//;
const self = fileURLToPath(import.meta.url);

// what a PDF says is mostly inside its compressed streams
function unpack(bytes) {
  const out = [bytes.toString('latin1')];
  for (const m of bytes.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { out.push(inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1')); } catch { /* not deflated */ }
  }
  return out.join('\n');
}

test('no local address in anything committed', () => {
  const found = [];
  for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const path = join(e.parentPath, e.name);
    if (AT_ROOT && !OURS.includes(relative(root, path).split('/')[0])) continue;
    if (!e.isFile() || path === self || /\.(mp4|webp|jpg|woff2)$/.test(path)) continue;
    const bytes = readFileSync(path);
    const hit = (path.endsWith('.pdf') ? unpack(bytes) : bytes.toString('utf8')).match(LOCAL);
    if (hit) found.push(`${relative(root, path)}: ${hit[0]}`);
  }
  assert.deepEqual(found, []);
});
