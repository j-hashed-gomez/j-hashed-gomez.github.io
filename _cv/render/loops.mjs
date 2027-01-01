// BASE=<address of the render copy> node loops.mjs <d|p> name... : draws each fragment frame by
// frame into frames/<name>-<set>/. STILL=0.5 draws only that fraction of it, for trying framings.
import { browser, sleep } from './cdp.mjs';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { CLIPS, FPS } from './clips.mjs';
const BASE = process.env.BASE;
if (!BASE) throw new Error('set BASE to the address the render copy is served on');
const [set, ...names] = process.argv.slice(2);
const b = await browser();
for (const name of names) {
  const c = CLIPS[name], [w, h] = c[set], dir = `frames/${name}-${set}`, dpr = (set === 'p' && c.dprp) || 1;
  const only = process.env.STILL === undefined ? null : +process.env.STILL;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const n = Math.round(c.len * FPS);
  await b.size(w, h, { dpr });
  await b.go('about:blank');
  await b.go(`${BASE}/paquete.html?t=${c.a}&q=2&lang=${c.lang || 'es'}${c.finale ? '' : '&clean=1&d=unfold10:1@999'}`);
  await b.until(`!!document.body.dataset.ready`);
  await b.ev(`paquete.render(${c.b})`); await sleep(500);
  await b.ev(`paquete.render(${c.a})`); await sleep(900);
  for (let i = 0; i < n; i++) {
    if (only !== null && i !== Math.round(only * (n - 1))) continue;
    // fast at first, at rest at the end
    const s = n === 1 ? 0 : 1 - (1 - i / (n - 1)) ** 1.6;
    const t = c.a + (c.b - c.a) * s;
    const from = (set === 'p' && c.fromp) || c.from, to = (set === 'p' && c.top) || c.to;
    const sway = from ? from.map((v, k) => v + (to[k] - v) * s) : null;
    const orbit = c.orbit ? [c.orbit[0] + (c.orbit[1] - c.orbit[0]) * s, c.orbit[2]] : null;
    const crop = set === 'p' && c.crop ? c.crop.map((v) => v * dpr) : null;
    const d = await b.ev(`(()=>{window.__sway=${JSON.stringify(sway)};window.__orbit=${JSON.stringify(orbit)};window.__crack=${JSON.stringify(c.crack ?? null)};
      paquete.render(${t.toFixed(5)});const s=document.getElementById('stage');const crop=${JSON.stringify(crop)};
      if(!crop)return s.toDataURL('image/jpeg',0.97);const out=document.createElement('canvas');const k=s.width/(innerWidth*devicePixelRatio);
      out.width=crop[2];out.height=crop[3];out.getContext('2d').drawImage(s,crop[0]*k,crop[1]*k,crop[2]*k,crop[3]*k,0,0,crop[2],crop[3]);return out.toDataURL('image/jpeg',0.97)})()`);
    writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
  }
  console.log(name, set, n);
}
if (b.log.length) console.log(b.log.slice(0, 5).join('\n'));
await b.close();
