// What a chat or a network shows for a pasted address.  node --test cv-build-2/test/card.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { cardTags, cardFile, AT_ROOT, OUT } from '../build.mjs';

const SITE = 'https://joseluis.gomezmarin.es';
const read = (p) => readFileSync(new URL(p, OUT), 'utf8');
// the journey's tags are in the patch until the move applies it
const journey = AT_ROOT ? read('paquete.html') : readFileSync(new URL('../journey/journey.patch', import.meta.url), 'utf8');
const PAGES = [
  ['index.html', read('index.html'), 'en'], ['es/index.html', read('es/index.html'), 'es'],
  ['resume.html', read('resume.html'), 'en'], ['paquete.html', journey, 'journey'],
];

// width and height, from the JPEG's own frame header
function size(jpeg) {
  for (let i = 2; i < jpeg.length;) {
    const marker = jpeg[i + 1];
    if (marker >= 0xc0 && marker <= 0xc2) return [jpeg.readUInt16BE(i + 7), jpeg.readUInt16BE(i + 5)];
    i += 2 + jpeg.readUInt16BE(i + 2);
  }
  return null;
}

for (const [file, html, card] of PAGES) {
  test(`${file} has the whole card in its HTML`, () => {
    const tags = Object.fromEntries([...html.matchAll(/<meta (?:property|name)="((?:og|twitter):[\w:]+)" content="([^"]*)">/g)].map((m) => [m[1], m[2]]));
    for (const k of ['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image:alt', 'og:locale', 'og:locale:alternate', 'twitter:title', 'twitter:description']) assert.ok(tags[k], k);
    assert.equal(tags['twitter:card'], 'summary_large_image');
    assert.equal(tags['og:image'], `${SITE}/${cardFile(card)}`);
    assert.equal(tags['twitter:image'], tags['og:image']);
    assert.equal(tags['og:image:type'], 'image/jpeg');
    assert.ok(tags['og:url'].startsWith(`${SITE}/`));
    assert.ok(tags['og:title'].length <= 60 && tags['og:description'].length <= 80, 'cut in a chat');
    assert.ok(Object.entries(tags).filter(([k]) => /url|image$/.test(k)).every(([, v]) => v.startsWith(`${SITE}/`)), 'an address outside the site');
    const path = new URL(cardFile(card), OUT);
    assert.ok(existsSync(path), cardFile(card));
    const jpeg = readFileSync(path);
    assert.deepEqual(size(jpeg), [Number(tags['og:image:width']), Number(tags['og:image:height'])]);
    assert.deepEqual(size(jpeg), [1200, 630]);
    assert.ok(jpeg.length < 300_000, `${jpeg.length} bytes`);
  });
}

test('the pages written by hand carry the same tags as the built ones', () => {
  assert.ok(read('resume.html').includes(cardTags('en')), 'paste cardTags(\'en\') into resume.html');
  assert.ok(journey.includes('noindex, nofollow'), 'the journey stays out of search engines');
});
