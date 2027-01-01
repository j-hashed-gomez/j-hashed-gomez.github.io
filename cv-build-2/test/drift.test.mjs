// The committed pages are exactly what ../resume-data.js generates today, and whatever
// they point at is there.  node --test cv-build-2/test/drift.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { page, readData, OUTPUTS } from '../build.mjs';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const data = readData();

for (const [file, lang] of OUTPUTS) {
  test(`${file} is up to date with resume-data.js`, () => {
    assert.equal(readFileSync(root(file), 'utf8'), page(data, lang), 'run: node cv-build-2/build.mjs');
  });

  test(`${file} carries every job, certification, training and paragraph`, () => {
    const text = readFileSync(root(file), 'utf8').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const wanted = [
      ...data.experience.flatMap((j) => [`id="${j.id}"`, j.title[lang], j.company, j.period[lang], j.description[lang], ...j.bullets[lang]]),
      ...data.certifications.map((c) => c.name), ...data.trainings.map((t) => t.name[lang]), ...data.about[lang], data.meta.email,
    ];
    for (const w of wanted) assert.ok(text.includes(w), `missing: ${w}`);
  });

  test(`${file} points only at files that exist, and loads nothing from elsewhere`, () => {
    const html = readFileSync(root(file), 'utf8');
    const base = new URL(file, new URL('../', import.meta.url));
    for (const [, url] of html.matchAll(/(?:src|srcset|href)="([^"#?]+)/g)) {
      if (/^(https?:|mailto:)/.test(url)) continue;
      assert.ok(statSync(new URL(url, base), { throwIfNoEntry: false }), `broken: ${url}`);
    }
    assert.ok(!/<(script|img|source)[^>]+(src|srcset)="https?:/.test(html));
  });
}

test('every fragment has both shapes, both codecs and a poster, under 500 KB each', () => {
  for (const clip of ['route', 'arrival', 'fleet', 'city', 'redhat', 'monolith', 'atos', 'ambar', 'mail', 'mail-en', 'ibm', 'tape']) {
    for (const shape of ['d', 'p']) {
      for (const ext of ['.av1.mp4', '.mp4', '.webp']) {
        const { size } = statSync(root(`assets/media/${clip}-${shape}${ext}`));
        assert.ok(size < 500_000, `${clip}-${shape}${ext}: ${size}`);
      }
    }
  }
});
