// BASE=<address the repository is served on> node render/pages.mjs
// What is made from the built page itself: the two PDFs and the two images a shared link shows.
// Addresses in them are the public ones, as they will be once the site is at the root.
import { browser, sleep } from './cdp.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE;
if (!BASE) throw new Error('set BASE to the address the repository is served on');
const SITE = 'https://joseluis.gomezmarin.es';
import { AT_ROOT, OUT } from '../build.mjs';
const assets = (p) => fileURLToPath(new URL(`assets/${p}`, OUT));
const DIR = AT_ROOT ? '/' : '/cv-build-2/';
const b = await browser();
for (const lang of ['en', 'es']) {
  const url = `${BASE}${DIR}${lang === 'es' ? 'es/' : ''}`;
  await b.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await b.size(1200, 630);
  await b.go(url);
  await b.ev('document.fonts.ready.then(()=>1)');
  await sleep(1500);
  const shot = await b.s('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  writeFileSync(assets(`og-${lang}.jpg`), Buffer.from(shot.data, 'base64'));
  await b.ev(`(()=>{for(const a of document.querySelectorAll('a[href]')){const u=new URL(a.href);
    if(u.origin===location.origin)a.href='${SITE}'+u.pathname.replace('${DIR}','/')+u.search+u.hash}})()`);
  await b.ev(`new Promise((r)=>{const i=new Image();i.onload=i.onerror=()=>r(1);i.src='${url}${lang === 'es' ? '../' : ''}assets/photo.jpg'})`);
  const pdf = Buffer.from((await b.s('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true })).data, 'base64');
  writeFileSync(assets(`pdf/cv-${lang}.pdf`), pdf);
  console.log(lang, 'pages', (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, 'bytes', pdf.length);
}
await b.close();
