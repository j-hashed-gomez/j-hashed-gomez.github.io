// Renders loop frames from the engine copy, frame by frame. node clips.mjs <set> [name...]
// Loop: frames t0-xf..t0 are kept aside and dissolved into the tail, so last -> first has no seam.
import { browser } from './cdp.mjs';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
const FPS = 24;
//            t0     len  xfade speed  desktop      phone       lang
export const CLIPS = {
  route:  { t0: 171.6, len: 5.0, xf: 1.0, speed: 1,    d: [1296, 996], p: [780, 660], q: '&d=unfold10:1@999' },
  city:   { t0: 130.3, len: 6.0, xf: 0.8, speed: 1,    d: [900, 900],  p: [780, 600] },
  mono:   { t0: 95.3,  len: 6.0, xf: 0.8, speed: 1,    d: [900, 900],  p: [780, 600] },
  mail:   { t0: 41.4,  len: 5.5, xf: 0.8, speed: 0.65,    d: [960, 960],  p: [780, 600] },
  'mail-en': { t0: 41.4, len: 5.5, xf: 0.8, speed: 0.65,  d: [960, 960],  p: [780, 600], lang: 'en' },
  tape:   { t0: 3.0,   len: 6.0, xf: 1.0, speed: 0.25, d: [1600, 600], p: [780, 600] },
};
const [set, ...names] = process.argv.slice(2);
const b = await browser();
for (const name of names) {
  const c = CLIPS[name], [w, h] = c[set], dir = `frames/${name}-${set}`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  await b.size(w, h);
  const xf = Math.round(c.xf * FPS), n = Math.round(c.len * FPS);
  const time = (i) => +(c.t0 + (i * c.speed) / FPS).toFixed(4);
  await b.go(`http://127.0.0.1:8791/paquete.html?t=${time(-xf)}&q=2&lang=${c.lang || 'es'}&clean=1${c.q || ''}`);
  await b.until(`!!document.body.dataset.ready`);
  await b.ev(`paquete.render(${time(0)})`); await new Promise((r) => setTimeout(r, 600));
  for (let i = -xf; i < n; i++) {
    const d = await b.ev(`(()=>{paquete.render(${time(i)});return document.getElementById('stage').toDataURL('image/jpeg',0.97)})()`);
    writeFileSync(`${dir}/${i < 0 ? 'pre' : 'f'}${String(i < 0 ? i + xf : i).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
  }
  console.log(name, set, n, 'frames');
}
if (b.log.length) console.log(b.log.slice(0, 5).join('\n'));
await b.close();
