// node loops.mjs <d|p> name... : draws each loop frame by frame from the journey's engine.
// A loop has no cut: over its length the scene's clock goes from a to b and back along
// (1 - cos)/2, and the camera sways on a sine of the same period. Frame N would be frame 0.
import { browser, sleep } from './cdp.mjs';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { CLIPS, FPS } from './clips.mjs';
const PORT = process.env.PORT || 8000;
const [set, ...names] = process.argv.slice(2);
const b = await browser();
for (const name of names) {
  const c = CLIPS[name], [w, h] = c[set], dir = `frames/${name}-${set}`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const n = Math.round(c.len * FPS);
  await b.size(w, h);
  await b.go(`http://127.0.0.1:${PORT}/paquete.html?t=${c.a}&q=2&lang=${c.lang || 'es'}&clean=1&d=unfold10:1@999`);
  await b.until(`!!document.body.dataset.ready`);
  await b.ev(`paquete.render(${c.b})`); await sleep(500);
  await b.ev(`paquete.render(${c.a})`); await sleep(500);
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const t = c.a + (c.b - c.a) * (1 - Math.cos(2 * Math.PI * f)) / 2;
    const base = (set === 'p' && c.basep) || c.base || [0, 0, 0];
    const sway = base.map((v, k) => v + (c.sway?.[k] || 0) * Math.sin(2 * Math.PI * f));
    const d = await b.ev(`(()=>{window.__sway=[${sway}];paquete.render(${t.toFixed(5)});return document.getElementById('stage').toDataURL('image/jpeg',0.97)})()`);
    writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
  }
  console.log(name, set, n);
}
if (b.log.length) console.log(b.log.slice(0, 5).join('\n'));
await b.close();
